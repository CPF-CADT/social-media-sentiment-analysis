import json
import math
from collections import Counter,defaultdict
from datetime import datetime,timedelta
from typing import Annotated
from fastapi import APIRouter,Query
from . import schema as s,ingest as src,youtube as yt
from .auth import Owner,settings
from .models_api import labels,enqueue
from .core import Db,Paging,prefix,fail,uid,now,env

router=APIRouter(prefix=prefix)

def corpus(db,r,collapse=True):
    rows=db.query("""SELECT c.id,c.body,c.published_at,c.external_id,c.like_count,c.reply_count,
        p.id AS prediction_id,p.status,p.confidence,p.probabilities,p.label,p.model_version,p.language,
        f.status AS feedback_status,f.suggested_label FROM predictions p
        JOIN comments c ON c.id=p.comment_id LEFT JOIN feedback f ON f.prediction_id=p.id
        WHERE p.run_id=:r AND c.video_id=:v ORDER BY c.id""",r=r["id"],v=r["video_id"])
    if collapse and json.loads(r["settings"])["exclude_repeated_text"]:
        rows=list({i["body"]:i for i in reversed(rows)}.values())
    return rows

def aggregate(rows,threshold=.6):
    counts=Counter(r["label"] or r["status"] for r in rows)
    mix={k:counts[k] for k in labels}
    n=sum(mix.values())
    scores=[i["confidence"] for i in rows if i["label"]]
    return dict(total=len(rows),scored=n,counts=mix|dict(unscorable=counts["unscorable_empty"]+counts["error"],
        unsupported_language=counts["unsupported_language"],errors=counts["error"]),
        shares={k:v/n if n else None for k,v in mix.items()},mean_confidence=sum(scores)/n if n else None,
        confidence_threshold=threshold,low_confidence_count=sum(x<threshold for x in scores),
        warnings=[k for k,flag in (("SMALL_SAMPLE",n<30),("LOW_COVERAGE",n<.8*len(rows))) if flag])

def trend(rows,grain,key=None):
    groups=defaultdict(list)
    for row in rows:
        if not row["published_at"]:
            continue
        day=datetime.fromisoformat(row["published_at"]).replace(hour=0,minute=0,second=0,microsecond=0)
        if grain=="week":
            day-=timedelta(days=day.weekday())
        if grain=="month":
            day=day.replace(day=1)
        groups[day.isoformat()].append(row)
    points=[]
    for day,items in sorted(groups.items()):
        a=aggregate(items)
        points.append(dict(bucket_start=day,scored=a["scored"],shares=a["shares"],counts={k:a["counts"][k] for k in labels}))
    return dict(points=points,run_id=key,basis="comment_published_at",granularity=grain,
        coverage=dict(total=len(rows),with_timestamp=sum(map(len,groups.values()))))

def split(raw,minimum=1,maximum=100):
    ids=raw.split(",")
    if not minimum<=len(ids)<=maximum or len(set(ids))!=len(ids) or "" in ids:
        fail(422)
    return ids

def latest(db,user,ids=None):
    videos=[src.video(db,user,i) for i in split(ids)] if ids else db.query(
        "SELECT * FROM videos WHERE user_id=:u AND NOT archived ORDER BY added_at DESC",u=user)
    for video in videos:
        if yt.allowed(video) and video["latest_completed_run_id"]:
            r=src.owned_run(db,user,video["latest_completed_run_id"],True)
            yield video,r,corpus(db,r)

def window(rows,start,end):
    return [i for i in rows if (not start or (i["published_at"] or "")>=start)
        and (not end or i["published_at"] is None or i["published_at"]<=end)]

@router.get("/analytics/trend")
def analytics(db:Db,user:Owner,granularity:s.Grain="week",video_ids:str="",
        start:datetime|None=Query(None,alias="from"),to:datetime|None=None)->s.Analytics:
    rows=[]
    series={}
    per_video=[]
    for v,r,items in latest(db,user,video_ids):
        subset=window(items,src.utc(start),src.utc(to))
        rows.extend(subset)
        series[v["id"]]=trend(subset,granularity,r["id"])
        per_video.append(dict(video_id=v["id"],title=v["title"],points=series[v["id"]]["points"]))
    return trend(rows,granularity)|dict(series=series,per_video=per_video)

@router.get("/dashboard")
def dashboard(db:Db,user:Owner,period:s.Period|None=Query(None,alias="range"))->s.Dashboard:
    prefs=settings(db,user)
    period=period or prefs["default_date_range"]
    days=int(period[:-1]) if period!="all" else None
    end=now()
    start=now(days=-days) if days else None
    rows=[]
    top=[]
    versions=set()
    for v,r,items in latest(db,user):
        rows.extend(items)
        versions.add(r["model_version"])
        item=src.summary(db,v)
        item["summary"]=aggregate(window(items,start,end),prefs["confidence_threshold"])
        if item["summary"]["scored"] and item["latest_run"]["status"] in src.done:
            top.append(item)
    current=window(rows,start,end)
    result=aggregate(current,prefs["confidence_threshold"]) if current else None
    if result and len(versions)>1:
        result["warnings"].append("DIFFERENT_MODEL_VERSION")
    delta=None
    if days and result and len(versions)==1 and all(i["published_at"] for i in rows):
        previous=aggregate([i for i in rows if now(days=-2*days)<=i["published_at"]<start])
        if min(result["scored"],previous["scored"])>=30:
            delta=100*(result["shares"]["positive"]-previous["shares"]["positive"])
    recent=src.list_runs(db,user,lambda items:items[:5],"","","",None,None)
    top.sort(key=lambda i:i["summary"]["shares"]["positive"],reverse=True)
    n=sum(1 for v in db.query("SELECT * FROM videos WHERE user_id=:u AND NOT archived AND latest_completed_run_id IS NOT NULL",u=user) if yt.allowed(v))
    return dict(videos_analyzed=n,comments_analyzed=result["scored"] if result else 0,summary=result,
        change=dict(metric="positive_share",delta_points=delta,window=period),
        trend=trend(current,"week"),top_videos=top[:5],recent_runs=recent)

@router.get("/runs/{id}/summary")
def summary(id:str,db:Db,user:Owner)->s.SentimentSummary:
    return json.loads(src.owned_run(db,user,id,True)["summary"])

@router.get("/runs/{id}/trend")
def run_trend(id:str,db:Db,user:Owner,granularity:s.Grain="week")->s.TrendResponse:
    r=src.owned_run(db,user,id,True)
    return trend(corpus(db,r),granularity,id)

def filtered(db,r,f):
    rows=corpus(db,r,False)
    repeats=Counter(i["body"] for i in rows)
    ids=split(f.ids,1,20) if f.ids else None
    threshold=json.loads(r["settings"])["confidence_threshold"]
    items=[]
    for row in window(rows,src.utc(f.published_from),src.utc(f.published_to)):
        confidence=row["confidence"]
        if (ids and str(row["id"]) not in ids or f.sentiment and row["label"] not in f.sentiment
            or f.q and f.q.casefold() not in row["body"].casefold()
            or f.status and f.status!=row["status"] or f.is_reply or f.language and f.language!=row["language"]
            or f.has_feedback is not None and f.has_feedback!=bool(row["feedback_status"])
            or f.min_likes is not None and (row["like_count"] is None or row["like_count"]<f.min_likes)
            or f.min_confidence is not None and (confidence is None or confidence<f.min_confidence)
            or f.max_confidence is not None and (confidence is None or confidence>f.max_confidence)):
            continue
        pred=dict(id=row["prediction_id"],model_version=row["model_version"],status=row["status"],
            label=row["label"],confidence=confidence,low_confidence=confidence is not None and confidence<threshold,
            probabilities=json.loads(row["probabilities"] or "null"))
        items.append(dict(id=row["id"],youtube_comment_id=row["external_id"] if r["kind"]!="import" and not row["external_id"].startswith("id:") and ":" not in row["external_id"] else None,
            text=row["body"],author_display_name=None,published_at=row["published_at"],like_count=row["like_count"],
            reply_count=row["reply_count"],is_reply=False,language=row["language"],text_repeat_count=repeats[row["body"]],prediction=pred,
            feedback=dict(status=row["feedback_status"],suggested_label=row["suggested_label"]) if row["feedback_status"] else None))
    def order(i):
        if f.sort.startswith("confidence"):
            return i["prediction"]["confidence"]
        return i["like_count"] if f.sort in ("likes","like_count") else i["published_at"]
    items.sort(key=lambda i:(order(i) is not None,order(i)),reverse=f.sort not in ("oldest","confidence_asc"))
    items.sort(key=lambda i:order(i) is None)
    return items

@router.get("/videos/{id}/comments",response_model_exclude_unset=True)
def comments(id:str,db:Db,user:Owner,filters:Annotated[s.Filters,Query()])->s.Page[s.CommentItem]:
    v=src.video(db,user,id)
    key=filters.run_id or v["latest_completed_run_id"]
    if not key:
        fail(409)
    r=src.owned_run(db,user,key,True)
    if r["video_id"]!=id:
        fail(404)
    return Paging(filters.limit,filters.cursor,filters.include_total)(filtered(db,r,filters))

def prediction(db,user,key):
    p=db.one("""SELECT p.* FROM predictions p JOIN analysis_runs r ON r.id=p.run_id
        WHERE p.id=:i AND r.user_id=:u""",i=key,u=user)
    if not p:
        fail(404)
    src.owned_run(db,user,p["run_id"],True)
    return p

@router.post("/predictions/{id}/feedback",status_code=201)
def feedback(id:int,body:s.Suggest,db:Db,user:Owner)->s.Feedback:
    p=prediction(db,user,id)
    if not p["label"] or p["label"]==body.suggested_label:
        fail(422)
    row=dict(created_at=now(),user_id=user,prediction_id=id,status="pending",**body.model_dump())
    db.insert("feedback",**row)
    return row

@router.delete("/predictions/{id}/feedback",status_code=204)
def withdraw(id:int,db:Db,user:Owner):
    prediction(db,user,id)
    db.query("DELETE FROM feedback WHERE user_id=:u AND prediction_id=:p",u=user,p=id)

def topic_state(db,key):
    task=db.one("SELECT * FROM tasks WHERE run_id=:r AND kind='topics' ORDER BY created_at DESC LIMIT 1",r=key)
    if task and task["result"] and task["status"]=="ready":
        return json.loads(task["result"])
    return dict(status="not_generated" if not task else "failed" if task["status"]=="failed" else "generating",topics=[])

@router.get("/runs/{id}/topics")
def topics(id:str,db:Db,user:Owner)->s.Topics:
    src.owned_run(db,user,id,True)
    return topic_state(db,id)

@router.post("/runs/{id}/topics",status_code=202)
def start_topics(id:str,db:Db,user:Owner)->s.Topics:
    db.owned("analysis_runs",id,user,True)
    src.owned_run(db,user,id,True)
    if topic_state(db,id)["status"] in ("not_generated","failed"):
        enqueue(db,user,"topics","topics",{},id)
    return topic_state(db,id)

def rule(key,number,text,metrics,ids=None,topics=None):
    from uuid import uuid5,NAMESPACE_URL
    return dict(id=str(uuid5(NAMESPACE_URL,key+str(number))),rule_id="R"+str(number),severity="attention" if number in (1,3,4) else "info",
        text=text,evidence=dict(metrics=metrics,comment_ids=ids or [],topic_ids=topics or []))

@router.get("/runs/{id}/recommendations")
def recommendations(id:str,db:Db,user:Owner)->s.Recommendations:
    a=summary(id,db,user)
    items=[]
    negative=float(env("NEGATIVE_SHARE",".25"))
    min_n=int(env("R1_MIN","200"))
    if a["scored"]>=min_n and a["shares"]["negative"]>=negative:
        items.append(rule(id,1,"Review negative comments.",dict(scored=a["scored"],share=a["shares"]["negative"],threshold=negative,min_n=min_n)))
    topic_min=float(env("R2_SHARE",".1"))
    positive=float(env("R2_POSITIVE",".7"))
    for topic in topics(id,db,user)["topics"]:
        share=topic["sentiment_counts"]["positive"]/topic["size"]
        if topic["share_of_scored"]>=topic_min and share>=positive:
            items.append(rule(id+topic["id"],2,"Review the positive response to this topic.",dict(positive=share,size=topic["size"],min_share=topic_min,min_positive=positive),topic["evidence_comment_ids"],[topic["id"]]))
    points=run_trend(id,db,user)["points"][-6:]
    if len(points)==6 and min(i["scored"] for i in points)>=50 and datetime.fromisoformat(points[-1]["bucket_start"])-datetime.fromisoformat(points[0]["bucket_start"])==timedelta(weeks=5):
        def fraction(group):
            return sum(i["counts"]["positive"] for i in group)/sum(i["scored"] for i in group)
        change=fraction(points[:3])-fraction(points[3:])
        drop=float(env("R3_DROP",".1"))
        if change>=drop:
            items.append(rule(id,3,"Positive share fell across consecutive three-week periods.",dict(drop=change,threshold=drop,min_weekly=50)))
    cutoff=float(env("R4_SHARE",".2"))
    if a["total"] and a["counts"]["unsupported_language"]/a["total"]>=cutoff:
        items.append(rule(id,4,"Language coverage limits interpretation.",dict(unsupported=a["counts"]["unsupported_language"],total=a["total"],threshold=cutoff)))
    return dict(items=items)

def compare_data(db,user,keys):
    items=[]
    messages={}
    dates=set()
    versions=set()
    recs=[]
    for key in keys:
        r=src.owned_run(db,user,key,True)
        versions.add(r["model_version"])
        a=json.loads(r["summary"])
        series=run_trend(key,db,user)
        points=series["points"]
        dates.add((points[0]["bucket_start"],points[-1]["bucket_start"]) if points else None)
        if a["scored"]<30:
            messages["SMALL_SAMPLE"]="Fewer than 30 scored comments."
        if not a["total"] or min(a["scored"],series["coverage"]["with_timestamp"])<.8*a["total"]:
            messages["LOW_COVERAGE"]="Limited scoring or timestamp coverage."
        video=src.summary(db,src.video(db,user,r["video_id"]))
        items.append(dict(video=video,run=src.brief(r),run_id=key,summary=a,trend=series,topics=topic_state(db,key)))
    if len(versions)>1:
        messages["DIFFERENT_MODEL_VERSION"]="Models differ between runs."
    if len(dates)>1:
        messages["DIFFERENT_DATE_RANGE"]="Observed calendar weeks differ."
    if len(items)==2 and not messages and items[0]["video"]["id"]!=items[1]["video"]["id"]:
        a,b=[i["summary"] for i in items]
        p=(a["counts"]["positive"]+b["counts"]["positive"])/(a["scored"]+b["scored"])
        se=math.sqrt(p*(1-p)*(1/a["scored"]+1/b["scored"]))
        if se:
            diff=a["shares"]["positive"]-b["shares"]["positive"]
            prob=math.erfc(abs(diff/se)/math.sqrt(2))
            alpha=float(env("R5_ALPHA",".05"))
            if prob<alpha:
                recs.append(rule("".join(keys),5,"Exploratory comment-level difference. Repeated commenters may violate independence. No causal conclusion.",dict(p=prob,difference=diff,n_a=a["scored"],n_b=b["scored"],alpha=alpha)))
    return dict(items=items,caveats=[dict(code=k,message=v) for k,v in messages.items()],recommendations=recs)

@router.get("/compare")
def compare(run_ids:str,db:Db,user:Owner)->s.Comparison:
    return compare_data(db,user,split(run_ids,2,4))
