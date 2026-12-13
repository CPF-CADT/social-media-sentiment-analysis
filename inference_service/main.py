import os
import secrets
import logging
from threading import Lock, Thread, Event
from datetime import datetime,UTC
from contextlib import asynccontextmanager
from fastapi import FastAPI,Header,Depends,HTTPException
from pydantic import BaseModel,Field
from typing import Annotated
from .predictor import load

lock=Lock()

def initialize(app,stopping):
    try:
        predictor,manifest=load()
        with lock:
            if stopping.is_set():
                predictor.close()
                return
            app.state.info=manifest|{"loaded_at":datetime.now(UTC).isoformat()}
            app.state.predictor=predictor
    except Exception as exc:
        logging.error("Model unavailable (%s)",type(exc).__name__)
        app.state.failure=("ARTIFACT_MISSING" if isinstance(exc,FileNotFoundError)
                           else "VERIFICATION_FAILED" if isinstance(exc,ValueError) else "LOAD_FAILED")

@asynccontextmanager
async def lifespan(app):
    app.state.predictor=None
    app.state.failure="LOADING"
    stopping=Event()
    Thread(target=initialize,args=(app,stopping),daemon=True).start()
    try:
        yield
    finally:
        stopping.set()
        with lock:
            if app.state.predictor is not None:
                app.state.predictor.close()
                app.state.predictor=None
            app.state.failure="STOPPING"

def authorize(x_internal_token:str=Header("")):
    key=os.getenv("INTERNAL_TOKEN","")
    if len(key)<32 or not secrets.compare_digest(x_internal_token,key):
        raise HTTPException(403)
    if not app.state.predictor:
        raise HTTPException(503,app.state.failure)

app=FastAPI(lifespan=lifespan,dependencies=[Depends(authorize)],docs_url=None,redoc_url=None,openapi_url=None)

class Request(BaseModel):
    request_id:str
    texts:list[Annotated[str,Field(max_length=5000)]]=Field(min_length=1,max_length=256)
    cache:bool=False

@app.get("/health/ready")
@app.get("/v1/model")
def info():
    return app.state.info

@app.post("/v1/predict")
def predict(body:Request):
    with lock:
        return dict(model_version=info()["version"],items=app.state.predictor.predict_detailed(body.texts,body.cache))

@app.post("/v1/embed")
def embed(body:Request):
    with lock:
        p=app.state.predictor
        return dict(model_version=info()["version"],vectors=p.embed(body.texts))
