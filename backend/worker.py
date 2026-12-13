"""Transactional task outbox. Every page or inference batch owns a fresh lease."""
import json
from tempfile import gettempdir
import time
import logging
from fastapi import HTTPException
from .core import DB,engine,uid,redis,now,dump,digest,fail
from . import models_api as ml,ingest as source,youtube as yt

class LostLease(Exception):
    pass

def guard(db,task):
    if task["run_id"]:
        row=db.one("SELECT status FROM analysis_runs WHERE id=:r FOR UPDATE",r=task["run_id"])
        if not row or row["status"]=="cancelled":
            raise LostLease()
    if not db.one("SELECT id FROM tasks WHERE id=:i AND lease=:l AND status='running' FOR UPDATE",i=task["id"],l=task["lease"]):
        raise LostLease()

def reschedule(db,t,**changes):
    db.update("tasks",t["id"],status="queued",lease=None,heartbeat=None,available=None,attempts=0,**changes)

def transition(db,r,status,**changes):
    if status!="paused_quota":
        changes.setdefault("error_code",None)
    db.update("analysis_runs",r["id"],status=status,**changes)
    if status!=r["status"]:
        source.event(db,r|dict(status=status))

def collect(db,t,r,v):
    checkpoint=json.loads(r["checkpoint"])
    key=v["youtube_video_id"]
    if "token" not in checkpoint:
        metadata,count=yt.fetch(db,t["user_id"],key)
        guard(db,t)
        db.update("videos",v["id"],**metadata)
        transition(db,r,"collecting",checkpoint=dump({"token":None}),reported_total=count)
        reschedule(db,t)
        return
    data=yt.fetch(db,t["user_id"],key,True,checkpoint["token"])
    guard(db,t)
    total=r["collected"]
    warnings=json.loads(r["warnings"])
    for item in data["items"]:
        if total>=source.cap:
            warnings.append("RUN_LIMIT")
            break
        comment=item["snippet"]["topLevelComment"]
        snippet=comment["snippet"]
        body=snippet["textDisplay"]
        if len(body)>5000:
            warnings.append("TEXT_TRUNCATED")
        cid=db.one("""INSERT INTO comments(video_id,external_id,body,published_at,like_count,reply_count)
            VALUES(:v,:e,:b,:p,:l,:n) ON CONFLICT(video_id,external_id) DO UPDATE SET external_id=excluded.external_id
            RETURNING id""",v=v["id"],e=comment["id"],b=body[:5000],p=source.utc(snippet["publishedAt"]),
            l=snippet.get("likeCount"),n=item["snippet"].get("totalReplyCount"))["id"]
        inserted=db.one("INSERT INTO members VALUES (:r,:c) ON CONFLICT DO NOTHING RETURNING comment_id",r=r["id"],c=cid)
        total+=int(bool(inserted))
    token=data.get("nextPageToken")
    if total>=source.cap and token:
        warnings.append("RUN_LIMIT")
        token=None
    if token and token==checkpoint["token"]:
        fail(409,"INVALID_PAGE")
    if not token and "RUN_LIMIT" not in warnings:
        missing=db.query("""SELECT id FROM comments c WHERE video_id=:v AND NOT EXISTS
            (SELECT 1 FROM members m WHERE m.run_id=:r AND m.comment_id=c.id)""",v=v["id"],r=r["id"])
        if missing:
            erase_comments(db,v,[i["id"] for i in missing])
    transition(db,r,"collecting" if token else "analyzing",collected=total,checkpoint=dump({"token":token}),
               warnings=dump(sorted(set(warnings))))
    reschedule(db,t,queue="collect" if token else "score")

def score(db,t,r):
    batch=db.query("""SELECT c.* FROM members m JOIN comments c ON m.comment_id=c.id
        LEFT JOIN predictions p ON p.run_id=m.run_id AND p.comment_id=m.comment_id
        WHERE m.run_id=:r AND p.id IS NULL ORDER BY c.id LIMIT 256""",r=r["id"])
    if not batch:
        guard(db,t)
        transition(db,r,"aggregating")
        reschedule(db,t)
        return
    version=r["model_version"]
    if ml.available(db)!=version:
        fail(503,"MODEL_UNAVAILABLE")
    threshold=json.loads(r["settings"])["confidence_threshold"]
    answers={}
    missing={}
    hashes={digest(row["body"]) for row in batch}
    keys={f"h{i}":h for i,h in enumerate(hashes)}
    placeholders=",".join(":"+k for k in keys)
    hits=db.query(f"""SELECT hash,result FROM prediction_cache WHERE video_id=:v AND hash IN ({placeholders})
            AND model_version=:m AND expires_at>:t""",v=r["video_id"],m=version,t=now(),**keys)
    answers.update({i["hash"]:json.loads(i["result"]) for i in hits})
    for row in batch:
        key=digest(row["body"])
        if key not in answers:
            missing[key]=row["body"]
    db.conn.commit()
    if missing:
        answers.update(zip(missing,ml.infer(version,list(missing.values()),threshold),strict=True))
    guard(db,t)
    scored=r["scored"]
    predictions=[]
    for row in batch:
        key=digest(row["body"])
        item=answers[key]
        scored+=int(item["status"]=="scored")
        if item["status"]!="error" and key in missing:
            db.query("""INSERT INTO prediction_cache(video_id,model_version,hash,result,expires_at)
                VALUES(:v,:m,:h,:res,:exp) ON CONFLICT DO NOTHING""",
                v=r["video_id"],m=version,h=key,res=dump(item),exp=now(hours=24))
            del missing[key]
        predictions.append(dict(run_id=r["id"],comment_id=row["id"],model_version=version,
            status=item["status"],label=item["label"],confidence=item["confidence"],language=item.get("language"),
            probabilities=dump(item["probabilities"]) if item["probabilities"] else None))
    db.bulk("predictions",predictions)
    transition(db,r,"analyzing",scored=scored,checkpoint=dump({"score_cursor":batch[-1]["id"]}))
    reschedule(db,t)

def finalize(db,t,r):
    from .analytics import corpus,aggregate,trend
    guard(db,t)
    rows=corpus(db,r,collapse=False)
    errors=sum(i["status"]=="error" for i in rows)
    if len(rows)!=r["collected"] or (errors and errors*50>=len(rows)):
        fail(409,"PREDICTION_ERRORS")
    warnings=json.loads(r["warnings"])
    if errors:
        warnings.append("PREDICTION_ERRORS")
    settings=json.loads(r["settings"])
    if settings["exclude_repeated_text"]:
        rows=corpus(db,r)
    result=aggregate(rows,settings["confidence_threshold"])
    result["warnings"]+=warnings
    transition(db,r,"completed_with_warnings" if warnings else "completed",finished_at=now(),
        summary=dump(result),trend=dump(trend(rows,"day",r["id"])),warnings=dump(warnings),error_code=None)
    db.update("videos",r["video_id"],latest_completed_run_id=r["id"])
    db.update("tasks",t["id"],status="ready",lease=None)

def perform(db,t):
    params=json.loads(t["params"])
    if t["kind"]=="playground":
        results=json.loads(t["result"] or "[]")
        batch=params["texts"][len(results):len(results)+256]
        if ml.available(db)!=params["version"]:
            fail(503,"MODEL_UNAVAILABLE")
        results.extend(ml.infer(params["version"],batch,params["threshold"]))
        guard(db,t)
        if len(results)<len(params["texts"]):
            reschedule(db,t,result=dump(results))
        else:
            db.update("tasks",t["id"],status="ready",result=dump(results),lease=None)
        return
    if t["kind"]=="report":
        from .reports import build
        build(db,t,params)
        return
    r=source.owned_run(db,t["user_id"],t["run_id"])
    if t["kind"]=="topics":
        from .topics import generate
        generate(db,t,r)
        return
    if not r["model_version"]:
        fail(503,"MODEL_UNAVAILABLE")
    if r["status"]=="queued" and t["queue"]=="score":
        guard(db,t)
        transition(db,r,"analyzing")
        reschedule(db,t)
        return
    if t["queue"]=="collect":
        collect(db,t,r,source.video(db,r["user_id"],r["video_id"]))
    elif r["status"]=="aggregating":
        finalize(db,t,r)
    else:
        score(db,t,r)

def failure(db,t,code):
    guard(db,t)
    r=db.owned("analysis_runs",t["run_id"],t["user_id"]) if t["kind"]=="analysis" else None
    if code=="YOUTUBE_QUOTA_EXHAUSTED" and r:
        reset=yt.clock()[1]
        transition(db,r,"paused_quota",resume_after=reset,error_code=code)
        db.update("tasks",t["id"],status="queued",available=reset,lease=None)
        return
    if code in ("YOUTUBE_RETRY","MODEL_UNAVAILABLE","INFERENCE_TIMEOUT") and t["attempts"]<4 and (not r or r["model_version"]):
        delay=(30,120,600,1800)[t["attempts"]]
        db.update("tasks",t["id"],status="queued",available=now(seconds=delay),attempts=t["attempts"]+1,lease=None)
        if r:
            source.event(db,r,code,"warning")
        return
    db.update("tasks",t["id"],status="failed",lease=None,error_code=code)
    if r:
        transition(db,r,"failed",error_code=code,finished_at=now())
        source.event(db,r,code,"error")

def execute(db,key):
    t=db.one("""UPDATE tasks SET status='running',lease=:lease,heartbeat=:t WHERE id=:k
        AND status='queued' AND (available IS NULL OR available<=:t) AND (expires_at IS NULL OR expires_at>:t)
        AND EXISTS(SELECT 1 FROM users WHERE users.id=tasks.user_id AND users.status='active') RETURNING *""",
        k=key,lease=uid(),t=now())
    if not t:
        return
    db.conn.commit()
    if t["kind"]=="analysis":
        db.query("UPDATE analysis_runs SET started_at=COALESCE(started_at,:t),resume_after=NULL WHERE id=:r AND status!='cancelled'",t=now(),r=t["run_id"])
        db.conn.commit()
    try:
        perform(db,t)
    except LostLease:
        db.conn.rollback()
        return
    except Exception as exc:
        db.conn.rollback()
        code=exc.detail[0] if isinstance(exc,HTTPException) else "JOB_ERROR"
        logging.error(dump(dict(task=key,code=code,exception=type(exc).__name__)))
        try:
            failure(db,t,code)
        except LostLease:
            db.conn.rollback()
            return
    db.conn.commit()

def work(key):
    with engine().connect() as conn:
        execute(DB(conn),key)

def reconcile(db,dispatch):
    for table in ("requests","prediction_cache","refresh_tokens"):
        db.query(f"DELETE FROM {table} WHERE expires_at<=:t",t=now())
    db.query("DELETE FROM imports WHERE expires_at<=:t AND run_id IS NULL",t=now())
    db.query("DELETE FROM tasks WHERE expires_at<=:t AND kind='playground'",t=now())
    db.query("UPDATE tasks SET content=NULL,status='expired',lease=NULL WHERE expires_at<=:t AND kind='report' AND status!='expired'",t=now())
    for v in db.query("SELECT * FROM videos WHERE expires_at<=:t",t=now()):
        purge(db,v["user_id"],v["id"])
    stale=db.query("""UPDATE tasks SET status='queued',lease=NULL,heartbeat=NULL WHERE status='running'
          AND heartbeat<:t RETURNING run_id""",t=now(minutes=-5))
    for row in stale:
        if row["run_id"]:
            source.event(db,db.one("SELECT * FROM analysis_runs WHERE id=:i",i=row["run_id"]),"RECOVERED","warning")
    db.conn.commit()
    tasks=db.query("""UPDATE tasks SET heartbeat=:t WHERE status='queued' AND (available IS NULL OR available<=:t)
        AND (heartbeat IS NULL OR heartbeat<:old) AND EXISTS(SELECT 1 FROM users WHERE users.id=tasks.user_id
        AND users.status='active') RETURNING id,queue""",t=now(),old=now(minutes=-2))
    db.conn.commit()
    for t in tasks:
        dispatch(t["queue"],t["id"])

def invalidate(db,user,ids):
    for task in db.query("SELECT * FROM tasks WHERE user_id=:u AND kind='report'",u=user):
        if ids.intersection(json.loads(task["params"])["run_ids"]):
            db.query("DELETE FROM tasks WHERE id=:i",i=task["id"])
    db.query("DELETE FROM requests WHERE user_id=:u",u=user)

def erase_comments(db,v,comment_ids):
    """Remove dependent immutable snapshots rather than serve stale derived values."""
    vid,user=v["id"],v["user_id"]
    db.owned("videos",vid,user,True)
    for start in range(0,len(comment_ids),500):
        binds={f"i{index}":value for index,value in enumerate(comment_ids[start:start+500])}
        ids=",".join(":"+k for k in binds)
        affected=db.query(f"""SELECT DISTINCT run_id FROM members JOIN comments ON comments.id=members.comment_id
            WHERE comments.video_id=:v AND comment_id IN ({ids})""",v=vid,**binds)
        runs={i["run_id"] for i in affected}
        if runs:
            invalidate(db,user,runs)
            for rid in runs:
                db.query("UPDATE videos SET latest_completed_run_id=NULL WHERE id=:v AND latest_completed_run_id=:r",v=vid,r=rid)
                db.query("DELETE FROM analysis_runs WHERE id=:r AND video_id=:v",r=rid,v=vid)
        db.query(f"DELETE FROM comments WHERE video_id=:v AND id IN ({ids})",v=vid,**binds)
    db.query("DELETE FROM prediction_cache WHERE video_id=:v",v=vid)
    db.audit(user,"erase_comments",vid,count=len(comment_ids))

def purge(db,user,vid):
    db.owned("videos",vid,user,True)
    ids={r["id"] for r in db.query("SELECT id FROM analysis_runs WHERE video_id=:v",v=vid)}
    invalidate(db,user,ids)
    db.query("DELETE FROM videos WHERE user_id=:u AND id=:v",u=user,v=vid)

def dispatch(queue,key):
    from rq import Queue
    Queue(queue,connection=redis()).enqueue("backend.worker.work",key,job_timeout=290,result_ttl=0)

if __name__=="__main__":
    from pathlib import Path
    from .runtime import validate_environment
    validate_environment()
    while True:
        try:
            with engine().connect() as connection:
                reconcile(DB(connection),dispatch)
            redis().set("creator:reconciled",now(),ex=60)
            (Path(gettempdir())/"reconciled").touch()
        except Exception as exc:
            logging.error("Reconcile failed (%s)",type(exc).__name__)
        time.sleep(3)
