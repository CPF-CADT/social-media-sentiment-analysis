import csv
import hmac
import io
import json
import secrets
from fastapi import APIRouter,Response,Request,HTTPException
from . import schema as s,analytics as a,ingest as src
from .auth import Owner,settings
from .models_api import enqueue,describe
from .core import Db,Key,Pager,now,env,fail,prefix,once,demo,uid,digest
from .worker import guard

router=APIRouter(prefix=prefix)
limit=int(env("EXPORT_LIMIT","100000"))
marker="DEMO DATA - NOT REAL ANALYSIS RESULTS" if demo else "Creator Insights"

def safe(value):
    text="" if value is None else str(value)
    return "'"+text if text.startswith(("\t","\r","\n")) or text.lstrip().startswith(("=","+","-","@")) else text

# Keep binary payloads out of metadata queries, including the history list.
metadata="""SELECT id,params,status,created_at,expires_at,result,error_code,length(content) AS size_bytes
            FROM tasks WHERE user_id=:u AND kind='report'"""

def record(db,user,key):
    row=db.one(metadata+" AND id=:i",u=user,i=key)
    if not row:
        fail(404)
    return authorized(db,user,row)

def authorized(db,user,row):
    params=json.loads(row["params"])
    for run in params["run_ids"]:
        src.owned_run(db,user,run,True)
    return public(row)

def public(row):
    params=json.loads(row["params"])
    status="expired" if row["expires_at"]<=now() else row["status"]
    return dict(id=row["id"],filters=params["filters"],status="generating" if status=="running" else status,kind=params["kind"],
        created_at=row["created_at"],expires_at=row["expires_at"],run_ids=params["run_ids"],
        row_limit=limit,truncated=row["result"]=="truncated",size_bytes=row["size_bytes"],error_code=row["error_code"])

@router.post("/reports",status_code=202)
def create(body:s.Export,db:Db,user:Owner,key:Key)->s.Report:
    def action():
        n=len(body.run_ids)
        if body.filters.run_id and body.run_ids!=[body.filters.run_id]:
            fail(422)
        if len(set(body.run_ids))!=n or (n<2 if body.kind=="pdf_comparison" else n!=1):
            fail(422)
        for run in body.run_ids:
            src.owned_run(db,user,run,True)
        params=body.model_dump(mode="json")|dict(include_neutral=settings(db,user)["include_neutral"])
        task=enqueue(db,user,"reports","report",params,expiry=now(hours=24))
        return record(db,user,task)
    return once(db,user,key,"reports",body.model_dump(),action)

@router.get("/reports",response_model_exclude_unset=True)
def reports(db:Db,user:Owner,page:Pager,kind:s.ReportKind|None=None)->s.Page[s.Report]:
    rows=db.query(metadata+" ORDER BY created_at DESC,id",u=user)
    visible=[]
    for row in rows:
        if kind and json.loads(row["params"])["kind"]!=kind:
            continue
        try:
            visible.append(authorized(db,user,row))
        except HTTPException as exc:
            if exc.status_code!=404:
                raise
    return page(visible)

@router.get("/reports/{id}")
def get(id:str,db:Db,user:Owner)->s.Report:
    return record(db,user,id)

def sign(key,user,expiry):
    secret=env("REPORT_SECRET","")
    if len(secret)<32:
        fail(503)
    return hmac.digest(secret.encode(),f"{key}:{user}:{expiry}".encode(),"sha256").hex()

@router.get("/reports/{id}/download")
def download(id:str,db:Db,user:Owner)->s.Download:
    report=record(db,user,id)
    if report["status"]!="ready":
        fail(409)
    expiry=min(now(minutes=5),report["expires_at"])
    signature=sign(id,user,expiry)
    from urllib.parse import urlencode
    query=urlencode(dict(expires=expiry,sig=signature))
    return dict(url=f"{prefix}/reports/{id}/file?{query}",expires_at=expiry)

@router.get("/reports/{id}/file",response_class=Response)
def file(id:str,expires:str,sig:str,db:Db,request:Request):
    # Same-origin navigation cannot attach a bearer. Require a second HttpOnly owner cookie.
    session=db.one("""SELECT t.user_id FROM refresh_tokens t JOIN users u ON u.id=t.user_id
        WHERE t.report_hash=:h AND NOT t.revoked AND t.expires_at>:t AND u.status='active'""",
        h=digest(request.cookies.get("report_session","")),t=now())
    if not session:
        fail(401)
    user=session["user_id"]
    if expires<=now() or not secrets.compare_digest(sig,sign(id,user,expires)):
        fail(404)
    report=record(db,user,id)
    if report["status"]!="ready":
        fail(404)
    pdf=report["kind"].startswith("pdf")
    content=db.owned("tasks",id,user)["content"]
    return Response(bytes(content),media_type="application/pdf" if pdf else "text/csv",
        headers={"Content-Disposition":"attachment; filename=creator-insights-"+id+"."+("pdf" if pdf else "csv")})

def build(db,t,params):
    user=t["user_id"]
    data=a.compare_data(db,user,params["run_ids"])
    output=io.BytesIO()
    truncated=False
    summaries=[]
    for item in data["items"]:
        r=src.owned_run(db,user,item["run_id"],True)
        model=db.one("SELECT * FROM model_versions WHERE version=:v",v=r["model_version"])
        metrics=item["summary"]
        summaries.append(dict(source=marker,run=r["id"],date=r["finished_at"],model=r["model_version"],
            verified=describe(db,model)["target_verified"],total=metrics["total"],scored=metrics["scored"],
            **metrics["counts"],timestamped=item["trend"]["coverage"]["with_timestamp"],
            caveats=", ".join(metrics["warnings"]+[c["code"] for c in data["caveats"]])))
    if params["kind"].startswith("pdf"):
        from reportlab.pdfgen.canvas import Canvas
        import textwrap
        canvas=Canvas(output)
        for summary in summaries:
            canvas.setFont("Helvetica-Bold",16)
            canvas.drawString(42,790,marker)
            canvas.setFont("Helvetica",11)
            y=750
            for k,v in summary.items():
                for line in textwrap.wrap(f"{k} = {v}",85):
                    canvas.drawString(42,y,line)
                    y-=19
            canvas.showPage()
        canvas.save()
    else:
        stream=io.StringIO(newline="")
        writer=csv.writer(stream)
        if params["kind"]=="csv_summary":
            writer.writerow(summaries[0].keys())
            writer.writerow(list(map(safe,summaries[0].values())))
        else:
            filters=s.Filters.model_validate(params["filters"])
            rows=a.filtered(db,r,filters)
            if not params["include_neutral"]:
                rows=[i for i in rows if i["prediction"]["label"]!="neutral"]
            truncated=len(rows)>limit
            writer.writerow([*summaries[0],"filters","comment_id","published_at","text","status","label","confidence"])
            for item in rows[:limit]:
                p=item["prediction"]
                writer.writerow(list(map(safe,[*summaries[0].values(),filters.model_dump_json(exclude_none=True),item["id"],
                    item["published_at"],item["text"],p["status"],p["label"],p["confidence"]])))
        output.write(stream.getvalue().encode("utf-8-sig"))
    guard(db,t)
    db.update("tasks",t["id"],status="ready",lease=None,content=output.getvalue(),result="truncated" if truncated else "complete")
