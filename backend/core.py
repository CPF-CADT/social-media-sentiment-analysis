from contextlib import asynccontextmanager
from .runtime import validate_environment
import hashlib
import json
import os
import logging
import time
from datetime import datetime, UTC, timedelta
from uuid import uuid4
from functools import lru_cache
from typing import Annotated
from fastapi import FastAPI, Request, Depends, HTTPException, Header
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteError
from . import schema as s

env = os.getenv
if env("APP_ENV","production") not in ("production","development","test") or env("APP_MODE","production") not in ("production","demo"):
    raise RuntimeError("Unknown environment")
production = env("APP_ENV","production") == "production"
demo = env("APP_MODE") == "demo"
auto = env("DEV_AUTO_USER") == "true"
if (production and (demo or auto)) or (auto and not demo):
    raise RuntimeError("Unsafe demo configuration")
mode = "demo" if demo else "production"
prefix = "/api/v1"
@asynccontextmanager
async def lifespan(application):
    validate_environment()
    # Uvicorn's default access records include signed report query strings.
    access = logging.getLogger("uvicorn.access")
    previously_disabled = access.disabled
    access.disabled = True
    try:
        yield
    finally:
        access.disabled = previously_disabled
        if engine.cache_info().currsize:
            engine().dispose()
        if redis.cache_info().currsize:
            redis().close()

app = FastAPI(lifespan=lifespan,title="Creator Insights",version="1.0.0",responses={
    k:{"model":s.ApiError} for k in [401,403,404,409,413,422,429,500,503,504]})
codes = {400:"VALIDATION_ERROR",401:"UNAUTHENTICATED",403:"FORBIDDEN",404:"NOT_FOUND",
         405:"METHOD_NOT_ALLOWED",409:"CONFLICT",413:"PAYLOAD_TOO_LARGE",422:"VALIDATION_ERROR",
         429:"RATE_LIMITED",500:"INTERNAL_ERROR",503:"SERVICE_UNAVAILABLE",504:"INFERENCE_TIMEOUT"}

def uid():
    return str(uuid4())

def now(**delta):
    return (datetime.now(UTC)+timedelta(**delta)).isoformat(timespec="microseconds")

def digest(value):
    return hashlib.sha256(value if isinstance(value,bytes) else value.encode()).hexdigest()

def dump(value):
    return json.dumps(value,sort_keys=True,allow_nan=False,default=str)

def fail(status,code=None,**details):
    raise HTTPException(status,(code or codes[status],details))

def error(request,status,code,details):
    return JSONResponse({"error":{"code":code,"message":code.replace("_"," ").capitalize(),
        "details":details,"request_id":request.state.rid}},status_code=status,
        headers={"Retry-After":str(details.get("seconds",60))} if status==429 else {})

@app.exception_handler(StarletteError)
async def http_error(request,exc):
    code,details = exc.detail if isinstance(exc.detail,tuple) else (codes.get(exc.status_code,"HTTP_ERROR"),{})
    return error(request,exc.status_code,code,details)

@app.exception_handler(RequestValidationError)
async def invalid(request,exc):
    return error(request,422,codes[422],{"fields":[list(e["loc"]) for e in exc.errors()]})

@app.middleware("http")
async def transport(request:Request,call_next):
    started=time.monotonic()
    request.state.rid=uid()
    try:
        if int(request.headers.get("content-length","0"))>105_000_000:
            response=error(request,413,codes[413],{})
        else:
            response=await call_next(request)
    except Exception as exc:
        conflict=type(exc).__name__=="IntegrityError"
        unavailable=type(exc).__name__ in ("OperationalError","TimeoutError","InterfaceError")
        status=409 if conflict else 503 if unavailable else 500
        logging.error(dump(dict(request_id=request.state.rid,failure=type(exc).__name__)))
        response=error(request,status,codes[status],{})
    response.headers.update({"X-Request-ID":request.state.rid,"X-Data-Mode":mode,
        "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Cache-Control":"no-store",
        "Content-Security-Policy":"default-src 'self'; frame-ancestors 'none'"})
    if production:
        response.headers["Strict-Transport-Security"]="max-age=31536000"
    elif request.url.path in ("/docs","/redoc"):
        del response.headers["Content-Security-Policy"]
    route=request.scope.get("route")
    logging.getLogger("uvicorn.error").info(dump(dict(request_id=request.state.rid,
        method=request.method,route=getattr(route,"path",None),status=response.status_code,
        elapsed_ms=round((time.monotonic()-started)*1000,2))))
    return response

@lru_cache
def engine():
    from sqlalchemy import create_engine
    url=os.environ["DATABASE_URL"]
    if not url.startswith("postgresql+psycopg://"):
        raise RuntimeError("PostgreSQL required")
    return create_engine(url,pool_timeout=3,connect_args={"connect_timeout":3},pool_pre_ping=True,hide_parameters=True)

@lru_cache
def redis():
    from redis import Redis
    return Redis.from_url(os.environ["REDIS_URL"],socket_connect_timeout=2,socket_timeout=5)

class DB:
    def __init__(self,connection):
        self.conn=connection

    def query(self,sql,**args):
        from sqlalchemy import text
        result=self.conn.execute(text(sql),args)
        return [dict(row) for row in result.mappings()] if result.returns_rows else []

    def one(self,sql,**args):
        rows=self.query(sql,**args)
        return rows[0] if rows else None

    def insert(self,table,**values):
        cols=",".join(values)
        binds=",".join(":"+k for k in values)
        self.query(f"INSERT INTO {table} ({cols}) VALUES ({binds})",**values)

    def bulk(self,table,rows):
        from sqlalchemy import text
        if rows:
            cols=",".join(rows[0])
            binds=",".join(":"+k for k in rows[0])
            self.conn.execute(text(f"INSERT INTO {table} ({cols}) VALUES ({binds})"),rows)

    def update(self,table,key,**values):
        sets=",".join(f"{k}=:{k}" for k in values)
        self.query(f"UPDATE {table} SET {sets} WHERE id=:_key",_key=key,**values)

    def owned(self,table,key,user,lock=False):
        suffix=" FOR UPDATE" if lock else ""
        row=self.one(f"SELECT * FROM {table} WHERE id=:k AND user_id=:u"+suffix,k=key,u=user)
        if not row:
            fail(404)
        return row

    def audit(self,user,action,target=None,**data):
        self.insert("audit_log",id=uid(),user_id=user,action=action,target=target,ts=now(),data=dump(data))

def database():
    with engine().connect() as conn:
        yield DB(conn)
        conn.commit()

Db=Annotated[DB,Depends(database,scope="function")]
Key=Annotated[str,Header(alias="Idempotency-Key",min_length=1,max_length=128)]

def once(db,user,key,path,body,action):
    db.one("SELECT id FROM users WHERE id=:u FOR UPDATE",u=user)
    db.query("DELETE FROM requests WHERE user_id=:u AND token=:k AND expires_at<=:t",u=user,k=key,t=now())
    fingerprint=digest(dump([path,body]))
    row=db.one("SELECT * FROM requests WHERE user_id=:u AND token=:k",u=user,k=key)
    if row:
        if fingerprint!=row["fingerprint"]:
            fail(409)
        return json.loads(row["result"])
    result=action()
    db.insert("requests",user_id=user,token=key,fingerprint=fingerprint,result=dump(result),expires_at=now(days=1))
    return result

class Paging:
    def __init__(self,limit:int=50,cursor:str="0",include_total:bool=False):
        if not 1<=limit<=100 or not cursor.isdecimal() or len(cursor)>10:
            fail(422)
        self.start=int(cursor)
        self.limit=limit
        self.total=include_total

    def __call__(self,items):
        end=self.start+self.limit
        result=dict(items=items[self.start:end],next_cursor=str(end) if end<len(items) else None)
        if self.total:
            result["total"]=len(items)
        return result

Pager=Annotated[Paging,Depends(Paging)]

@app.get(prefix+"/health/live")
def live()->dict[str,bool]:
    return {"live":True}
