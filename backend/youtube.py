import re
import json
from urllib.parse import urlsplit,parse_qs
from datetime import datetime,UTC,timedelta
from zoneinfo import ZoneInfo
import httpx
from .core import env,fail,now

def canonical(raw):
    value=raw.strip()
    if re.fullmatch("[A-Za-z0-9_-]{11}",value):
        return value
    try:
        url=urlsplit(value)
        host=url.netloc.lower()
        if url.scheme not in ("http","https") or "\\" in value or any(c.isspace() for c in value):
            return None
        parts=url.path.strip("/").split("/")
        if host=="youtu.be" and len(parts)==1:
            key=parts[0]
        elif host in ("youtube.com","www.youtube.com","m.youtube.com"):
            if parts==["watch"]:
                ids=parse_qs(url.query,keep_blank_values=True).get("v",[])
                key=ids[0] if len(ids)==1 else ""
            elif len(parts)==2 and parts[0] in ("live","embed","shorts"):
                key=parts[1]
            else:
                return None
        else:
            return None
        return key if re.fullmatch("[A-Za-z0-9_-]{11}",key) else None
    except ValueError:
        return None

def configured():
    return bool(env("YOUTUBE_APPROVED")=="true" and env("YOUTUBE_API_KEY")
                and int(env("YT_RETENTION_DAYS","0"))>0)

def permitted(user,key):
    if not configured():
        return False
    grants=json.loads(env("YT_GRANTS","{}"))
    ids=grants.get(user) if isinstance(grants,dict) else None
    return isinstance(ids,list) and key in ids

def clock():
    local=datetime.now(ZoneInfo("America/Los_Angeles"))
    reset=(local+timedelta(days=1)).replace(hour=0,minute=0,second=0,microsecond=0)
    return local.date().isoformat(),reset.astimezone(UTC).isoformat(timespec="microseconds")

def reserve(db,user):
    day,_=clock()
    for owner,cap in [("*",int(env("YT_LIMIT","10000"))*.9),(user,int(env("YT_USER_LIMIT","1000")))]:
        row=db.one("""INSERT INTO youtube_quota_usage(day,owner,units) VALUES (:day,:owner,1)
            ON CONFLICT(day,owner) DO UPDATE SET units=youtube_quota_usage.units+1
            WHERE youtube_quota_usage.units<:cap RETURNING units""",day=day,owner=owner,cap=int(cap))
        if not row:
            db.conn.rollback()
            fail(409,"YOUTUBE_QUOTA_EXHAUSTED")
    db.conn.commit()

def fetch(db,user,key,comments=False,token=None):
    if not permitted(user,key):
        fail(403,"POLICY_REQUIRED")
    params=dict(part="snippet",videoId=key,maxResults=100,textFormat="plainText",order="time") if comments else dict(part="snippet,statistics",id=key)
    if token:
        params["pageToken"]=token
    reserve(db,user)
    try:
        response=httpx.get("https://www.googleapis.com/youtube/v3/"+("commentThreads" if comments else "videos"),
            params=params,headers={"X-Goog-Api-Key":env("YOUTUBE_API_KEY")},timeout=15)
        if response.status_code>=500 or response.status_code==429:
            fail(503,"YOUTUBE_RETRY")
        data=response.json()
    except (httpx.HTTPError,ValueError):
        fail(503,"YOUTUBE_RETRY")
    if response.is_error:
        reasons={e.get("reason") for e in data.get("error",{}).get("errors",[])}
        if reasons & {"quotaExceeded","dailyLimitExceeded"}:
            fail(409,"YOUTUBE_QUOTA_EXHAUSTED")
        if "commentsDisabled" in reasons:
            fail(409,"YOUTUBE_COMMENTS_DISABLED")
        if response.status_code==404 or "videoNotFound" in reasons:
            fail(409,"YOUTUBE_VIDEO_UNAVAILABLE")
        fail(409,"YOUTUBE_ACCESS_DENIED")
    if comments:
        return data
    if not data.get("items"):
        fail(409,"YOUTUBE_VIDEO_UNAVAILABLE")
    item=data["items"][0]
    snippet=item["snippet"]
    count=item.get("statistics",{}).get("commentCount")
    return dict(title=snippet["title"],channel_title=snippet["channelTitle"],published_at=snippet["publishedAt"],
        thumbnail_url=snippet.get("thumbnails",{}).get("medium",{}).get("url")),int(count) if count is not None else None

def allowed(video):
    return video["source"]=="csv_dataset" or (video["expires_at"]>now() and permitted(video["user_id"],video["youtube_video_id"]))
