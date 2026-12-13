import json
import secrets
from typing import Annotated
from fastapi import APIRouter, Request, Response, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id
from cryptography.exceptions import InvalidKey
from .core import Db, digest, dump, uid, now, fail, redis, prefix, production, auto, env
from . import schema as s

router=APIRouter(prefix=prefix)
cookie_path=prefix+"/auth"

def password(value,encoded=None):
    salt=bytes.fromhex(encoded[:32]) if encoded else secrets.token_bytes(16)
    kdf=Argon2id(salt=salt,length=32,iterations=3,lanes=4,memory_cost=65536)
    if encoded:
        try:
            kdf.verify(value.encode(),bytes.fromhex(encoded[32:]))
            return True
        except InvalidKey:
            return False
    return salt.hex()+kdf.derive(value.encode()).hex()

def limit(key,n,seconds=60):
    script="""
    local t=redis.call('TIME')
    local ms=t[1]*1000+math.floor(t[2]/1000)
    redis.call('ZREMRANGEBYSCORE',KEYS[1],0,ms-ARGV[1]*1000)
    if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) then return 0 end
    redis.call('ZADD',KEYS[1],ms,ARGV[3])
    redis.call('EXPIRE',KEYS[1],ARGV[1])
    return 1"""
    try:
        allowed=redis().eval(script,1,"limit:"+digest(key),seconds,n,uid())
    except Exception:
        fail(503)
    if not allowed:
        fail(429,seconds=seconds)

def create(db,body,role="user"):
    user=uid()
    db.insert("users",id=user,email=body.email.lower(),display_name=body.display_name,
              password_hash=password(body.password),created_at=now(),role=role)
    db.insert("user_settings",id=user,payload=s.Settings().model_dump_json())
    db.audit(user,"register")
    return db.one("SELECT * FROM users WHERE id=:u",u=user)

def current(request:Request,db:Db,credentials:Annotated[HTTPAuthorizationCredentials|None,Depends(HTTPBearer(auto_error=False))]):
    if auto and not credentials:
        user=db.one("SELECT * FROM users WHERE email='demo@example.org'")
        if not user:
            user=create(db,s.Register(email="demo@example.org",display_name="Demo",password=secrets.token_hex(32)))
    else:
        user=db.one("""SELECT u.* FROM users u JOIN refresh_tokens t ON t.user_id=u.id
            WHERE access_hash=:h AND NOT revoked AND access_until>:t""",
            h=digest(credentials.credentials if credentials else ""),t=now())
    if not user or user["status"]!="active":
        fail(401)
    if request.method!="GET":
        path=request.url.path[len(prefix):]
        limit(user["id"]+"write",60)
        if path.startswith("/predict"):
            limit(user["id"]+"predict",30)
        if path in ("/reports","/imports"):
            limit(user["id"]+path,10 if path=="/reports" else 5,3600)
    return user

Identity=Annotated[dict,Depends(current)]

def owner(user:Identity)->str:
    return user["id"]

Owner=Annotated[str,Depends(owner)]

def admin(user:Identity,request:Request,db:Db):
    if user["role"]!="admin":
        fail(403)
    db.audit(user["id"],request.method,request.url.path)
    return user["id"]

Admin=Annotated[str,Depends(admin)]

def settings(db,user):
    return json.loads(db.one("SELECT payload FROM user_settings WHERE id=:u",u=user)["payload"])

def issue(db,user,response,family=None):
    access,refresh=secrets.token_urlsafe(32),secrets.token_urlsafe(48)
    report=secrets.token_urlsafe(32)
    response.set_cookie("report_session",report,max_age=1209600,path=prefix+"/reports",secure=production,httponly=True,samesite="strict")
    db.insert("refresh_tokens",id=digest(refresh),user_id=user["id"],family=family or uid(),report_hash=digest(report),
              access_hash=digest(access),access_until=now(minutes=15),expires_at=now(days=14))
    response.set_cookie("refresh",refresh,max_age=1209600,path=cookie_path,secure=production,httponly=True,samesite="lax")
    db.audit(user["id"],"refresh" if family else "login")
    return dict(user=user,access_token=access)

def throttle(request,body):
    limit("auth:"+request.client.host,5)
    limit("email:"+body.email.lower(),5)

@router.post("/auth/register")
def register(body:s.Register,request:Request,response:Response,db:Db)->s.Session:
    throttle(request,body)
    return issue(db,create(db,body),response)

@router.post("/auth/login")
def login(body:s.Login,request:Request,response:Response,db:Db)->s.Session:
    throttle(request,body)
    user=db.one("SELECT * FROM users WHERE email=:e",e=body.email.lower())
    valid=password(body.password,user["password_hash"] if user else "0"*96)
    if not user or not valid or user["status"]!="active":
        db.audit(None,"login_failed")
        db.conn.commit()
        fail(401)
    return issue(db,user,response)

def rotate(request,db,logout=False):
    if not env("ORIGIN") or request.headers.get("origin")!=env("ORIGIN") or request.headers.get("x-csrf")!="1":
        fail(403)
    row=db.one("SELECT * FROM refresh_tokens WHERE id=:h FOR UPDATE",h=digest(request.cookies.get("refresh","")))
    if not row:
        fail(401)
    if logout or row["revoked"] or row["expires_at"]<=now():
        db.query("UPDATE refresh_tokens SET revoked=true WHERE family=:f",f=row["family"])
        db.audit(row["user_id"],"logout" if logout else "refresh_reuse")
        db.conn.commit()
        if not logout:
            fail(401)
    db.update("refresh_tokens",row["id"],revoked=True)
    return row

csrf_docs={"parameters":[{"name":name,"in":location,"required":True,"schema":{"type":"string"}}
    for name,location in (("Origin","header"),("X-CSRF","header"),("refresh","cookie"))]}

@router.post("/auth/refresh",openapi_extra=csrf_docs)
def refresh(request:Request,response:Response,db:Db)->s.Session:
    row=rotate(request,db)
    user=db.one("SELECT * FROM users WHERE id=:u AND status='active'",u=row["user_id"])
    if not user:
        fail(401)
    return issue(db,user,response,row["family"])

@router.post("/auth/logout",status_code=204,openapi_extra=csrf_docs)
def logout(request:Request,response:Response,db:Db):
    rotate(request,db,True)
    response.delete_cookie("refresh",path=cookie_path)
    response.delete_cookie("report_session",path=prefix+"/reports")

@router.get("/me")
def me(user:Identity)->s.AuthUser:
    return user

@router.patch("/me")
def profile(body:s.Profile,user:Identity,db:Db)->s.AuthUser:
    changes=body.model_dump(exclude_none=True)
    if changes:
        db.update("users",user["id"],**changes)
        db.audit(user["id"],"profile_updated",fields=sorted(changes))
    return user|changes

@router.delete("/me",status_code=204)
def remove(body:s.Confirm,user:Identity,db:Db,response:Response):
    if body.email.lower()!=user["email"]:
        fail(422)
    db.audit(user["id"],"account_deleted")
    db.query("DELETE FROM youtube_quota_usage WHERE owner=:u",u=user["id"])
    db.query("DELETE FROM users WHERE id=:u",u=user["id"])
    response.delete_cookie("refresh",path=cookie_path)
    response.delete_cookie("report_session",path=prefix+"/reports")

@router.get("/me/settings")
def preferences(db:Db,user:Owner)->s.Settings:
    return settings(db,user)

@router.patch("/me/settings")
def save(body:s.Settings,db:Db,user:Owner)->s.Settings:
    value=settings(db,user)|body.model_dump(exclude_unset=True)
    db.update("user_settings",user,payload=dump(value))
    db.audit(user,"settings_updated",fields=sorted(body.model_fields_set))
    return value
