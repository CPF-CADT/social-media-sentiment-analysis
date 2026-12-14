import math
from datetime import datetime,UTC
from fastapi import APIRouter,Query,HTTPException
from fastapi.responses import PlainTextResponse
from .core import app,prefix,engine,DB,Db,Pager,fail,now,mode,env,redis
from . import schema as s,models_api as ml,youtube as yt,ingest
from .auth import Admin

router=APIRouter(prefix=prefix)

def health_state():
    from .runtime import live_queues
    workers=dict.fromkeys(("collect","score","reports","topics"),"unknown")
    checks=dict(reconciler="unknown",database="unavailable",redis="unavailable",inference="unconfigured",
                youtube="configured" if yt.configured() else "authorization required",
                verification="unknown")
    model=None
    try:
        with engine().connect() as conn:
            db=DB(conn)
            model=ml.active(db)
            checks["database"]="ok"
            checks["verification"]=("no active model" if not model else
                "verified" if ml.describe(db,model)["target_verified"] else "unverified")
    except Exception:
        pass
    try:
        connection=redis()
        if connection.ping():
            checks["redis"]="ok"
            checks["reconciler"]="ok" if connection.exists("creator:reconciled") else "unavailable"
            available=live_queues(connection)
            workers={name:"ok" if name in available else "unavailable" for name in workers}
    except Exception:
        pass

    state=checks["verification"]
    if len(env("INTERNAL_TOKEN",""))>=32:
        try:
            info=ml.remote(probe=True)
            checks["inference"]=info if isinstance(info,str) else "ok"
            if isinstance(info,str):
                state=info.replace("_"," ")
            elif model:
                state="verification failed"
                ml.check(model,info)
                if checks["verification"]=="verified":
                    state="ready"
                elif model.get("overridden") and ml.private_ready(model):
                    state="provisional"
        except (HTTPException,ValueError,TypeError,AttributeError):
            if checks["inference"]!="ok":
                checks["inference"]="unavailable"
                if model:
                    state="inference unavailable"
    elif model:
        state="inference unconfigured"
    core=checks["database"]==checks["redis"]=="ok"
    loaded=state in ("ready","provisional")
    ready=core and loaded and workers["score"]==checks["reconciler"]=="ok"
    return dict(status="unavailable" if not core else "ok" if ready and all(
        v=="ok" for v in workers.values()) else "degraded",mode=mode,checks=checks,
        workers=workers,model_state=state,analysis_ready=ready,model_loaded=loaded,
        model_version=model["version"] if model else None)

@router.get("/health")
def health()->s.Health:
    return health_state()

@router.get("/health/ready")
def ready()->s.Readiness:
    state=health_state()
    checks={k:"ok" if v=="ok" else "error" for k,v in
            (state["checks"]|state["workers"]).items() if k not in ("youtube","verification")}
    checks["model"]="ok" if state["model_loaded"] else "error"
    if state["status"]=="unavailable":
        fail(503,"SERVICE_UNAVAILABLE",checks=checks)
    return dict(status="ready" if state["status"]=="ok" else "degraded",checks=checks)

@router.get("/admin/overview")
def overview(db:Db,user:Admin)->s.Overview:
    from rq import Queue
    queues={}
    for name in ("collect","score","reports","topics"):
        q=Queue(name,connection=redis())
        jobs=q.get_jobs(offset=0,length=1)
        oldest=jobs[0].enqueued_at if jobs else None
        queues[name]=dict(depth=len(q),oldest_seconds=(datetime.now(UTC)-oldest.replace(tzinfo=UTC)).total_seconds() if oldest else None)
    day,reset=yt.clock()
    quota=db.one("SELECT units FROM youtube_quota_usage WHERE day=:d AND owner='*'",d=day)
    samples=sorted(map(float,redis().lrange("latency",0,999)))
    def percentile(p):
        return samples[math.ceil(len(samples)*p)-1] if samples else None
    runs={r["status"]:r["n"] for r in db.query(
        "SELECT status,count(*) AS n FROM analysis_runs GROUP BY status")}
    failures=db.query("""SELECT error_code AS code,count(*) AS count FROM analysis_runs
        WHERE status='failed' AND finished_at>=:t GROUP BY error_code ORDER BY count DESC""",t=now(days=-1))
    return dict(queues=[dict(name=k,depth=v["depth"],oldest_age_seconds=v["oldest_seconds"]) for k,v in queues.items()],
        runs_by_status=runs,failures_24h=dict(total=sum(r["count"] for r in failures),top_error_codes=failures),
        youtube_quota=dict(used_today=quota["units"] if quota else 0,daily_limit=int(env("YT_LIMIT","10000")),resets_at=reset),
        inference_ready=health_state()["model_loaded"],inference_latency_ms=dict(p50=percentile(.5),p95=percentile(.95)))

@app.get("/metrics",response_class=PlainTextResponse)
def metrics(db:Db,user:Admin):
    data=overview(db,user)
    lines=[f"creator_inference_ready {int(data['inference_ready'])}",f"creator_quota_used {data['youtube_quota']['used_today']}"]
    for key,value in data["inference_latency_ms"].items():
        if value is not None:
            lines.append(f"creator_{key}_ms {value}")
    for values in data["queues"]:
        queue=values["name"]
        for key in ("depth","oldest_age_seconds"):
            value=values[key]
            if value is not None:
                lines.append(f'creator_{key}{{queue="{queue}"}} {value}')
    for failure in data["failures_24h"]["top_error_codes"]:
        code,n=failure["code"],failure["count"]
        lines.append(f'creator_failures_24h{{code="{code}"}} {n}')
    return "\n".join(lines)+"\n"

@router.get("/admin/runs",response_model_exclude_unset=True)
def runs(db:Db,user:Admin,page:Pager,status:str="",video_id:str="",kind:str="",
         start:datetime|None=Query(None,alias="from"),to:datetime|None=None,user_id:str="")->s.Page[s.AdminRun]:
    result=ingest.list_runs(db,user_id,page,status,video_id,kind,start,to)
    for row in result["items"]:
        row.update(db.one("SELECT v.title AS video_title,u.email AS user_email FROM videos v JOIN users u ON u.id=v.user_id WHERE v.id=:v",v=row["video_id"]))
    return result

@router.post("/admin/runs/{id}/requeue",status_code=202)
def recover(id:str,db:Db,user:Admin)->s.RunBrief:
    row=db.one("SELECT * FROM analysis_runs WHERE id=:k FOR UPDATE",k=id)
    if not row:
        fail(404)
    if row["status"] not in ingest.running or row["status"]=="paused_quota":
        fail(409)
    result=db.one("""UPDATE tasks SET heartbeat=NULL,lease=NULL,status='queued',available=NULL
       WHERE run_id=:r AND kind='analysis' AND (status='queued' OR heartbeat<:t) RETURNING id""",r=id,t=now(minutes=-5))
    if not result:
        fail(409)
    ingest.event(db,row,"ADMIN_REQUEUE")
    return ingest.brief(row)

@router.get("/admin/users",response_model_exclude_unset=True)
def users(db:Db,user:Admin,page:Pager,q:str="")->s.Page[s.User]:
    return page(db.query("""SELECT id,email,display_name,role,status,onboarding_completed,created_at,NULL AS last_active_at FROM users
        WHERE lower(email) LIKE :q OR lower(display_name) LIKE :q ORDER BY email""",q="%"+q.lower()+"%"))

@router.patch("/admin/users/{id}")
def manage(id:str,body:s.Manage,db:Db,user:Admin)->s.User:
    if id==user and (body.status=="disabled" or body.role=="user"):
        fail(409)
    changes=body.model_dump(exclude_none=True)
    if not changes:
        fail(422)
    if not db.one("SELECT id FROM users WHERE id=:i FOR UPDATE",i=id):
        fail(404)
    db.update("users",id,**changes)
    db.query("UPDATE refresh_tokens SET revoked=true WHERE user_id=:i",i=id)
    db.audit(user,"manage",id,changes=changes)
    return db.one("SELECT * FROM users WHERE id=:i",i=id)

review_sql="""SELECT f.*,c.body AS comment_text,p.label AS model_label,c.video_id,v.title AS video_title,u.email AS user_email
        FROM feedback f JOIN predictions p ON p.id=f.prediction_id JOIN comments c ON c.id=p.comment_id
        JOIN videos v ON v.id=c.video_id JOIN users u ON u.id=f.user_id"""

@router.get("/admin/feedback",response_model_exclude_unset=True)
def feedback(db:Db,user:Admin,page:Pager,status:str="")->s.Page[s.ReviewItem]:
    rows=db.query(review_sql+" WHERE (:s='' OR f.status=:s) ORDER BY f.id",s=status)
    return page([r for r in rows if yt.allowed(db.one("SELECT * FROM videos WHERE id=:v",v=r["video_id"]))])

@router.patch("/admin/feedback/{id}")
def review(id:int,body:s.Review,db:Db,user:Admin)->s.ReviewItem:
    if not db.one("SELECT id FROM feedback WHERE id=:i FOR UPDATE",i=id):
        fail(404)
    db.update("feedback",id,status=body.status)
    db.audit(user,"review",id,decision=body.status)
    result=db.one(review_sql+" WHERE f.id=:i",i=id)
    if not yt.allowed(db.one("SELECT * FROM videos WHERE id=:v",v=result["video_id"])):
        fail(404)
    return result
