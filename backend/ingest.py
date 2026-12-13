import csv
import io
import json
from datetime import datetime,UTC
from typing import Literal
from fastapi import APIRouter,Request,HTTPException
from .core import Db,Pager,Key,once,uid,now,dump,digest,env,fail,prefix
from .models_api import enqueue,active
from .auth import Owner,settings
from . import youtube as yt,schema as s

router=APIRouter(prefix=prefix)
running=("queued","collecting","analyzing","aggregating","paused_quota")
done=("completed","completed_with_warnings")
cap=int(env("RUN_LIMIT","50000"))
upload_limit=int(env("CSV_BYTES","10485760"))

def brief(row):
    fields=("id","video_id","status","kind","model_version","requested_at","started_at","finished_at","resume_after","error_code")
    return {k:row[k] for k in fields}|dict(stage=row["status"],warnings=json.loads(row["warnings"]),
        progress=dict(collected=row["collected"],reported_total=row["reported_total"],scored=row["scored"],
        percent=100 if row["status"] in done else None))

def event(db,run,code=None,level="info"):
    state=run["status"]
    db.insert("run_events",run_id=run["id"],ts=now(),level=level,stage=state,code=code or state,
        message=(code or state).replace("_"," ").capitalize(),request_id=run["request_id"])

def video(db,user,key):
    v=db.owned("videos",key,user)
    if not yt.allowed(v):
        fail(404)
    return v

def owned_run(db,user,key,complete=False):
    row=db.owned("analysis_runs",key,user)
    video(db,user,row["video_id"])
    if complete and row["status"] not in done:
        fail(409)
    return row

def history(db,v):
    return db.query("SELECT * FROM analysis_runs WHERE video_id=:v AND user_id=:u ORDER BY requested_at DESC,id",v=v["id"],u=v["user_id"])

def summary(db,v,detail=False):
    runs=history(db,v)
    completed=next((r for r in runs if r["id"]==v["latest_completed_run_id"]),None)
    key=v["youtube_video_id"]
    result=v|dict(url="https://www.youtube.com/watch?v="+key if key else None,
        latest_run=brief(runs[0]) if runs else None,comments_collected=runs[0]["collected"] if runs else 0,
        summary=json.loads(completed["summary"]) if completed else None)
    if detail:
        result["runs"]=[brief(r) for r in runs]
    return result

def new_run(db,user,v,kind,rid):
    db.one("SELECT id FROM users WHERE id=:u FOR UPDATE",u=user)
    if v["archived"]:
        fail(409)
    rows=db.query("SELECT * FROM analysis_runs WHERE user_id=:u AND status IN ('queued','collecting','analyzing','aggregating','paused_quota')",u=user)
    for r in rows:
        if r["video_id"]==v["id"]:
            return brief(r)
    if len(rows)>=int(env("CONCURRENT_RUNS","3")):
        fail(429)
    version=active(db)
    key=uid()
    db.insert("analysis_runs",id=key,user_id=user,video_id=v["id"],model_version=version["version"] if version else None,
        kind=kind,status="queued",requested_at=now(),settings=dump(settings(db,user)),request_id=rid)
    collect=v["source"]=="youtube" and kind!="rescore_with_active_model"
    if not collect:
        db.query("""INSERT INTO members(run_id,comment_id) SELECT :r,id FROM comments
            WHERE video_id=:v ORDER BY id LIMIT :n""",r=key,v=v["id"],n=cap)
        count=db.one("SELECT count(*) AS n FROM members WHERE run_id=:r",r=key)["n"]
        db.update("analysis_runs",key,collected=count,reported_total=count)
    enqueue(db,user,"collect" if collect else "score","analysis",{},key)
    row=db.owned("analysis_runs",key,user)
    event(db,row)
    return brief(row)

def validate_urls(db,user,urls,live=False):
    results=[]
    seen=set()
    for raw in urls:
        key=yt.canonical(raw)
        row=dict(input=raw,canonical_video_id=key,title=None,thumbnail_url=None,video_id=None,reason_code=None)
        existing=db.one("SELECT * FROM videos WHERE youtube_video_id=:k AND user_id=:u",k=key,u=user)
        if not key:
            status="invalid_format"
        elif key in seen:
            status="duplicate_in_request"
        elif not yt.permitted(user,key):
            status="unavailable"
            row["reason_code"]="POLICY_REQUIRED"
        elif existing:
            status="already_added"
            row.update(video_id=existing["id"],existing_video_id=existing["id"],title=existing["title"],thumbnail_url=existing["thumbnail_url"])
        else:
            status="valid"
            if live:
                try:
                    metadata,_=yt.fetch(db,user,key)
                    row.update(metadata)
                    yt.fetch(db,user,key,True)
                except HTTPException as exc:
                    row["reason_code"]=exc.detail[0]
                    status="comments_disabled" if exc.detail[0]=="YOUTUBE_COMMENTS_DISABLED" else "unavailable"
        seen.add(key)
        results.append(row|dict(status=status))
    return results

@router.post("/videos/validate")
def validate(body:s.URLs,db:Db,user:Owner)->s.Validations:
    return dict(results=validate_urls(db,user,body.urls,True))

@router.post("/videos",status_code=202)
def submit(body:s.Submit,db:Db,user:Owner,key:Key,request:Request)->s.Submission:
    def action():
        results=[]
        for item in validate_urls(db,user,body.urls):
            status=item["status"]
            result=dict(input=item["input"],outcome="already_added" if status=="already_added" else "rejected",
                video_id=item["video_id"],run_id=None,reason_code=item["reason_code"] or status.upper())
            if status=="valid":
                vid=uid()
                db.insert("videos",id=vid,user_id=user,source="youtube",youtube_video_id=item["canonical_video_id"],
                    added_at=now(),expires_at=now(days=int(env("YT_RETENTION_DAYS"))))
                result.update(outcome="added",video_id=vid,reason_code=None)
                if body.analyze:
                    try:
                        run=new_run(db,user,video(db,user,vid),"initial",request.state.rid)
                        result.update(outcome="queued",run_id=run["id"])
                    except HTTPException as exc:
                        if exc.status_code!=429:
                            raise
                        db.query("DELETE FROM videos WHERE id=:i",i=vid)
                        result.update(outcome="rejected",video_id=None,reason_code="RATE_LIMITED")
            results.append(result)
        return dict(results=results)
    return once(db,user,key,"videos",body.model_dump(),action)

@router.get("/videos",response_model_exclude_unset=True)
def videos(db:Db,user:Owner,page:Pager,q:str="",archived:bool=False,
    status:Literal["all","completed","active","attention"]="all",
    sort:Literal["added_desc","comments_desc","positive_desc","positive_asc"]="added_desc")->s.Page[s.VideoSummary]:
    items=[]
    for v in db.query("SELECT * FROM videos WHERE user_id=:u AND archived=:a ORDER BY added_at DESC,id",u=user,a=archived):
        if not yt.allowed(v) or q.lower() not in " ".join(v[k] or "" for k in ("title","channel_title","youtube_video_id")).lower():
            continue
        item=summary(db,v)
        state=(item["latest_run"] or {}).get("status")
        if status=="all" or (status=="completed" and item["summary"]) or (status=="active" and state in running) or (status=="attention" and state in ("failed","paused_quota")):
            items.append(item)
    if sort=="comments_desc":
        items.sort(key=lambda i:-i["comments_collected"])
    elif sort.startswith("positive"):
        def order(item):
            share=item["summary"]["shares"]["positive"] if item["summary"] else None
            return (share is None,(share or 0)*(-1 if sort.endswith("desc") else 1))
        items.sort(key=order)
    return page(items)

@router.get("/videos/{id}")
def detail(id:str,db:Db,user:Owner)->s.VideoDetail:
    return summary(db,video(db,user,id),True)

@router.delete("/videos/{id}",status_code=204)
def archive(id:str,db:Db,user:Owner):
    video(db,user,id)
    db.update("videos",id,archived=True)

@router.post("/videos/{id}/restore")
def restore(id:str,db:Db,user:Owner)->s.VideoSummary:
    video(db,user,id)
    db.update("videos",id,archived=False)
    return summary(db,video(db,user,id))

@router.post("/videos/{id}/runs",status_code=202)
def reanalyze(id:str,body:s.Reanalysis,db:Db,user:Owner,key:Key,request:Request)->s.RunBrief:
    return once(db,user,key,"run/"+id,body.mode,lambda:new_run(db,user,video(db,user,id),body.mode,request.state.rid))

def utc(value):
    if not value:
        return None
    date=datetime.fromisoformat(value) if isinstance(value,str) else value
    return (date if date.tzinfo else date.replace(tzinfo=UTC)).astimezone(UTC).isoformat(timespec="microseconds")

def list_runs(db,user,page,status,video_id,kind,start,end):
    rows=db.query("SELECT * FROM analysis_runs "+("WHERE user_id=:u " if user else "")+"ORDER BY requested_at DESC,id",u=user)
    states=running if status=="active" else status.split(",")
    return page([brief(r) for r in rows if (not status or r["status"] in states)
        and (not video_id or r["video_id"]==video_id) and (not kind or r["kind"]==kind)
        and (not start or r["requested_at"]>=utc(start)) and (not end or r["requested_at"]<=utc(end))
        and yt.allowed(db.owned("videos",r["video_id"],r["user_id"]))])

from fastapi import Query

@router.get("/runs",response_model_exclude_unset=True)
def runs(db:Db,user:Owner,page:Pager,status:str="",video_id:str="",kind:str="",
         start:datetime|None=Query(None,alias="from"),to:datetime|None=None)->s.Page[s.RunBrief]:
    return list_runs(db,user,page,status,video_id,kind,start,to)

@router.get("/runs/{id}")
def run(id:str,db:Db,user:Owner)->s.RunBrief:
    return brief(owned_run(db,user,id))

@router.get("/runs/{id}/events")
def events(id:str,db:Db,user:Owner)->s.Events:
    owned_run(db,user,id)
    return dict(items=db.query("SELECT * FROM run_events WHERE run_id=:r ORDER BY id",r=id))

@router.post("/runs/{id}/cancel",status_code=202)
def cancel(id:str,db:Db,user:Owner)->s.RunBrief:
    row=db.owned("analysis_runs",id,user,True)
    if row["status"] not in running:
        fail(409)
    db.update("analysis_runs",id,status="cancelled",finished_at=now(),resume_after=None)
    db.query("UPDATE tasks SET status='cancelled',lease=NULL WHERE run_id=:r",r=id)
    row=db.owned("analysis_runs",id,user)
    event(db,row)
    return brief(row)

@router.post("/runs/{id}/retry",status_code=202)
def retry(id:str,db:Db,user:Owner,request:Request)->s.RunBrief:
    row=owned_run(db,user,id)
    if row["status"]=="paused_quota":
        db.query("UPDATE tasks SET available=:t WHERE run_id=:r AND status='queued'",t=now(),r=id)
        return brief(row)
    if row["status"]!="failed":
        fail(409)
    return new_run(db,user,video(db,user,row["video_id"]),row["kind"],request.state.rid)

def parse(raw):
    if len(raw)>upload_limit:
        fail(413)
    try:
        source=raw.decode("utf-8-sig")
        if "\x00" in source:
            fail(422)
        reader=csv.reader(io.StringIO(source,newline=""),strict=True)
        headers=next(reader)
        if not headers or len(headers)>100 or len(set(headers))!=len(headers) or not all(h.strip() for h in headers):
            fail(422)
        rows=[]
        for line in reader:
            if len(rows)>=int(env("CSV_ROWS","100000")):
                fail(413)
            rows.append(line)
        return headers,rows
    except (UnicodeError,csv.Error,StopIteration):
        fail(422)

def mapped(record,mapping):
    columns,rows=parse(bytes(record["payload"]))
    fields=mapping.model_dump(exclude_none=True)
    if not set(fields.values())<=set(columns) or len(set(fields.values()))!=len(fields):
        fail(422)
    valid,errors,seen=[],[],set()
    duplicates=invalid=0
    for index,line in enumerate(rows,2):
        values=dict(zip(columns,line))
        def field(name):
            return values.get(fields.get(name),"").strip()
        try:
            text=field("text")
            if len(line)!=len(columns) or not text or len(text)>int(env("TEXT_LIMIT","5000")):
                raise ValueError()
            stamp=utc(field("published_at"))
            likes=int(field("like_count")) if field("like_count") else None
            if likes is not None and not 0<=likes<=2147483647:
                raise ValueError()
            external="id:"+digest(field("comment_id")) if field("comment_id") else record["fingerprint"]+":"+str(index)
            if external in seen:
                duplicates+=1
                continue
            seen.add(external)
            valid.append(dict(body=text,external_id=external,published_at=stamp,like_count=likes))
        except (ValueError,OverflowError):
            invalid+=1
            if len(errors)<20:
                errors.append(dict(row_number=index,code="INVALID_ROW",message="Check text, column count, ISO date and likes"))
    return valid,dict(valid_rows=len(valid),invalid_rows=invalid,duplicate_rows=duplicates,errors=errors,
        warnings=["RUN_LIMIT"] if len(valid)>cap else [])

multipart={"requestBody":{"required":True,"content":{"multipart/form-data":{"schema":{"type":"object",
    "required":["file"],"properties":{"file":{"type":"string","format":"binary"},"title":{"type":"string"},"video_id":{"type":"string"}}}}}}}

@router.post("/imports",status_code=201,openapi_extra=multipart)
async def upload(request:Request,db:Db,user:Owner)->s.Preview:
    if int(request.headers.get("content-length","0"))>upload_limit+65536:
        fail(413)
    async with request.form(max_files=1,max_fields=2) as form:
        file=form.get("file")
        if not (getattr(file,"filename","") or "").lower().endswith(".csv"):
            fail(422)
        raw=await file.read(upload_limit+1)
        title=str(form.get("title","")).strip()
        vid=form.get("video_id") or None
    if vid and not isinstance(vid,str):
        fail(422)
    if vid:
        if video(db,user,vid)["source"]!="csv_dataset":
            fail(403)
    elif not title or len(title)>150:
        fail(422)
    headers,rows=parse(raw)
    fingerprint=digest(raw)
    prior=db.one("SELECT * FROM imports WHERE user_id=:u AND fingerprint=:f",u=user,f=fingerprint)
    if prior and not prior["run_id"] and prior["expires_at"]<=now():
        db.query("DELETE FROM imports WHERE id=:i AND run_id IS NULL",i=prior["id"])
        prior=None
    if prior:
        if prior["run_id"] or prior["video_id"]!=vid:
            fail(409,"DUPLICATE_IMPORT",run_id=prior["run_id"])
        key=prior["id"]
    else:
        key=uid()
        db.insert("imports",id=key,user_id=user,title=title,video_id=vid,fingerprint=fingerprint,payload=raw,expires_at=now(hours=24))
    suggested={h.lower():h for h in headers if h.lower() in s.Mapping.model_fields}
    return dict(id=key,detected_columns=headers,suggested_mapping=suggested,row_count=len(rows),
        preview_rows=[dict(zip(headers,r)) for r in rows[:5]],errors_preview=[])

def pending(db,user,key):
    record=db.owned("imports",key,user,True)
    if record["run_id"] or record["expires_at"]<=now():
        fail(409)
    return record

@router.patch("/imports/{id}/mapping")
def mapping(id:str,body:s.Mapping,db:Db,user:Owner)->s.ValidationCounts:
    record=pending(db,user,id)
    _,counts=mapped(record,body)
    db.update("imports",id,mapping=body.model_dump_json())
    return counts

@router.post("/imports/{id}/commit",status_code=202)
def commit(id:str,db:Db,user:Owner,key:Key,request:Request)->s.RunBrief:
    def action():
        record=pending(db,user,id)
        if not record["mapping"]:
            fail(409)
        rows,counts=mapped(record,s.Mapping.model_validate_json(record["mapping"]))
        vid=record["video_id"] or uid()
        if not record["video_id"]:
            db.insert("videos",id=vid,user_id=user,source="csv_dataset",title=record["title"],added_at=now())
        v=video(db,user,vid)
        if v["source"]!="csv_dataset" or any(r["status"] in running for r in history(db,v)):
            fail(409)
        known={r["external_id"] for r in db.query("SELECT external_id FROM comments WHERE video_id=:v",v=vid)}
        rows=[row for row in rows if row["external_id"] not in known]
        if not rows or len(rows)+len(known)>cap:
            fail(422,"NO_NEW_ROWS" if not rows else "RUN_LIMIT")
        db.bulk("comments",[dict(video_id=vid,**row) for row in rows])
        run=new_run(db,user,v,"import",request.state.rid)
        db.update("imports",id,run_id=run["id"],video_id=vid,payload=None)
        return run
    return once(db,user,key,"commit/"+id,{},action)
