import json
import math
import time
import httpx
from fastapi import APIRouter,Header
from .core import Db,env,prefix,uid,dump,now,fail,redis,Pager
from .auth import Admin,Owner,settings
from . import schema as s

router=APIRouter(prefix=prefix)
labels=("negative","neutral","positive")

def remote(path="/v1/model",texts=None,cache=False,*,probe=False):
    token=env("INTERNAL_TOKEN","")
    if len(token)<32:
        fail(503,"MODEL_UNAVAILABLE")
    started=time.monotonic()
    try:
        response=httpx.request("GET" if texts is None else "POST",
            env("INFERENCE_URL","http://inference:8001")+path,
            headers={"X-Internal-Token":token},trust_env=False,
            json=None if texts is None else dict(request_id=uid(),texts=texts,cache=cache),
            timeout=httpx.Timeout(120 if texts else 3,connect=2))
        if probe and response.status_code==503:
            reason=response.json().get("detail")
            if reason in ("LOADING","ARTIFACT_MISSING","VERIFICATION_FAILED","LOAD_FAILED"):
                return reason.lower()
        response.raise_for_status()
        result=response.json()
    except httpx.TimeoutException:
        fail(504)
    except (httpx.HTTPError,ValueError):
        fail(503,"MODEL_UNAVAILABLE")
    if texts:
        try:
            redis().lpush("latency",(time.monotonic()-started)*1000)
            redis().ltrim("latency",0,999)
        except Exception:
            pass
    return result

def active(db):
    return db.one("SELECT * FROM model_versions WHERE status='active'")

def provisional(model):
    return bool(model and model["version"].startswith("provisional-fasttext-"))

def private_ready(model):
    from urllib.parse import urlsplit
    if not provisional(model) or not override_allowed():
        return False
    info=json.loads(model["manifest"])
    return (env("YOUTUBE_APPROVED","")=="false" and env("MODEL_VERSION","")==model["version"]
            and info.get("architecture")=="fasttext-svm-v1"
            and len(env("TRUSTED_MANIFEST_SHA256",""))==64
            and info.get("manifest_sha256")==env("TRUSTED_MANIFEST_SHA256","")
            and all(urlsplit(env(k,"")).hostname=="127.0.0.1" for k in
                    ("ORIGIN","DATABASE_URL","REDIS_URL","INFERENCE_URL")))

def available(db):
    model=active(db)
    if not model or not (describe(db,model)["target_verified"] or
                         (model.get("overridden") and private_ready(model))):
        fail(503,"MODEL_UNAVAILABLE")
    check(model)
    return model["version"]

def check(model,data=None):
    if data is None:
        data=remote()
    manifest=json.loads(model["manifest"])
    if (not isinstance(data,dict) or manifest.get("version")!=model["version"]
            or (manifest.get("manifest_sha256") and manifest["manifest_sha256"]!=data.get("manifest_sha256"))):
        fail(503,"MODEL_UNAVAILABLE")
    if any(not manifest.get(k) or data.get(k)!=manifest[k] for k in (
            "version","artifact_sha256","pretrained","library_versions",
            "training_dataset_sha256","snapshot_sha256","research_sha256")):
        fail(503,"MODEL_UNAVAILABLE")

def infer(version,texts,threshold,cache=False):
    if not version:
        fail(503,"MODEL_UNAVAILABLE")
    response=remote("/v1/predict",texts,cache)
    if not isinstance(response,dict) or not isinstance(response.get("items"),list) or not response.get("model_version"):
        fail(503,"MODEL_UNAVAILABLE")
    items=response["items"]
    if response["model_version"]!=version or len(items)!=len(texts):
        fail(503,"MODEL_UNAVAILABLE")
    for item in items:
        try:
            result=s.PredictionResult.model_validate(item,strict=True)
            if result.status=="scored":
                probs=result.probabilities.model_dump() if result.probabilities else {}
                if (set(probs)!=set(labels) or not all(0<=v<=1 for v in probs.values())
                        or not math.isclose(sum(probs.values()),1,abs_tol=1e-5)
                        or result.label not in probs or probs[result.label]!=max(probs.values())
                        or result.confidence is None or not math.isclose(result.confidence,max(probs.values()),abs_tol=1e-5)):
                    raise ValueError("Invalid probabilities")
            elif any(x is not None for x in (result.label,result.confidence,result.probabilities)):
                raise ValueError("Unscored result contains a prediction")
        except (ValueError,TypeError):
            fail(503,"MODEL_UNAVAILABLE")
        item["low_confidence"]=item["status"]=="scored" and item["confidence"]<threshold
    return items

def gate(metrics,proof):
    return bool(metrics and metrics["label_source"]=="human_adjudicated" and metrics["n"]>=1500
        and metrics["accuracy"]>=.85 and all(proof.get(k) is True for k in ("unseen_videos","independent_review","frozen","natural_mix"))
        and len(proof.get("eval_set_sha256",""))==64 and proof.get("kappa") is not None
        and all(metrics["per_class"][k]["recall"]>=float(env("RECALL_FLOOR","0")) for k in labels))

def override_allowed():
    return env("APP_ENV")=="test" and env("ALLOW_OVERRIDE")=="true"

def describe(db,model):
    manifest=json.loads(model["manifest"]) if model else {}
    rows=db.query("SELECT * FROM model_evaluations WHERE model_id=:m ORDER BY evaluated_at DESC",m=model["id"]) if model else []
    row=next((r for r in rows if json.loads(r["metrics"])["label_source"]=="human_adjudicated"),rows[0] if rows else None)
    metrics=json.loads(row["metrics"]) if row else None
    verified=bool(row and gate(metrics,json.loads(row["provenance"])) and not model["overridden"] and not provisional(model))
    return dict(id=model["id"] if model else None,status=model["status"] if model else None,
        name=manifest.get("name","Frozen ensemble") if model else None,version=manifest.get("version"),
        training_date=manifest.get("training_date"),activated_at=model["activated_at"] if model else None,
        languages=manifest.get("languages",["en"]) if model else [],target_verified=verified,evaluation=metrics,
        **{k:(metrics or {}).get(k) for k in ("label_source","accuracy","macro_f1","evaluated_at")},
        override_allowed=override_allowed(),gate_message=None if verified else "Independent evaluation required",
        target_note=None if verified else "Accuracy target not yet verified. Confidence is uncalibrated.")

@router.get("/model")
def metadata(db:Db,user:Owner)->s.Model:
    return describe(db,active(db))

@router.get("/admin/models",response_model_exclude_unset=True)
def models(db:Db,user:Admin,page:Pager)->s.Page[s.Registered]:
    return page([describe(db,m) for m in db.query("SELECT * FROM model_versions ORDER BY version")])

@router.post("/admin/models/{id}/activate")
def activate(id:str,body:s.Activate,db:Db,user:Admin)->s.Activation:
    db.query("LOCK TABLE model_versions IN SHARE ROW EXCLUSIVE MODE")
    model=db.one("SELECT * FROM model_versions WHERE id=:i",i=id)
    if not model:
        fail(404)
    verified=describe(db,model|{"overridden":False})["target_verified"]
    allowed=override_allowed()
    if provisional(model) and not private_ready(model):
        fail(409,"MODEL_GATE_FAILED")
    if not verified and (not allowed or len((body.override_reason or "").strip())<20):
        fail(409,"MODEL_GATE_FAILED",override_allowed=allowed,gate_message="Independent evaluation gate not met")
    check(model)
    db.query("UPDATE model_versions SET status='retired' WHERE status='active'")
    db.update("model_versions",id,status="active",activated_at=now(),overridden=not verified)
    db.audit(user,"activate",id,reason=body.override_reason,verified=verified)
    return dict(activated=True,model=describe(db,active(db)))

@router.post("/predict")
def predict(body:s.Single,db:Db,user:Owner)->s.Result:
    version=available(db)
    return dict(model_version=version,prediction=infer(version,[body.text],settings(db,user)["confidence_threshold"])[0])

@router.post("/predict/batch")
def batch(body:s.Batch,db:Db,user:Owner)->s.Results:
    version=available(db)
    return dict(model_version=version,items=infer(version,body.texts,settings(db,user)["confidence_threshold"]))

def enqueue(db,user,queue,kind,params,run=None,expiry=None):
    key=uid()
    db.insert("tasks",id=key,user_id=user,queue=queue,kind=kind,params=dump(params),
        run_id=run,status="queued",created_at=now(),expires_at=expiry)
    return key

def job_info(db,user,key,page):
    task=db.owned("tasks",key,user)
    if task["kind"]!="playground" or task["expires_at"]<=now():
        fail(404)
    params=json.loads(task["params"])
    items=[item|dict(index=i,text=params["texts"][i]) for i,item in enumerate(json.loads(task["result"] or "[]"))]
    state={"ready":"completed","running":"analyzing"}.get(task["status"],task["status"])
    return dict(items=page(items),total=len(params["texts"]),scored=sum(i["status"]=="scored" for i in items),id=key,status=state,
        model_version=json.loads(task["params"])["version"],expires_at=task["expires_at"],error_code=task["error_code"])

@router.post("/predict/jobs",status_code=202,response_model_exclude_unset=True)
def start(body:s.Bulk,db:Db,user:Owner,idempotency_key:str|None=Header(None,max_length=128))->s.Job:
    from .core import Paging,once
    def create():
        return enqueue(db,user,"score","playground",dict(texts=body.texts,version=available(db),
            threshold=settings(db,user)["confidence_threshold"]),expiry=now(hours=1))
    key=once(db,user,idempotency_key,"predict/jobs",body.texts,create) if idempotency_key else create()
    return job_info(db,user,key,Paging())

@router.get("/predict/jobs/{id}",response_model_exclude_unset=True)
def job(id:str,db:Db,user:Owner,page:Pager)->s.Job:
    return job_info(db,user,id,page)
