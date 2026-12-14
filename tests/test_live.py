"""Opt-in only on an isolated migrated CI database and Redis."""
import os
import unittest
from backend.core import engine,redis,uid,prefix,DB
from backend.main import app
from fastapi.testclient import TestClient

@unittest.skipUnless(os.getenv("CI_INTEGRATION")=="1","needs isolated PostgreSQL 16 and Redis")
class Services(unittest.TestCase):
    def test_rate_limit(self):
        from backend.auth import limit
        key=uid()
        limit(key,2)
        limit(key,2)
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as error:
            limit(key,2)
        self.assertEqual(error.exception.status_code,429)

    def test_successful_rq_fixture(self):
        from unittest.mock import patch
        from rq import SimpleWorker,Queue
        from backend.worker import reconcile,dispatch
        from backend.core import dump
        client=TestClient(app,base_url="https://testserver")
        email=uid()+"@example.org"
        auth=client.post(prefix+"/auth/register",json=dict(email=email,display_name="Fixture",password=uid()))
        self.assertEqual(auth.status_code,200,auth.text)
        headers={"Authorization":"Bearer "+auth.json()["access_token"]}
        version="test-only-"+uid()
        with engine().begin() as conn:
            DB(conn).insert("model_versions",id=uid(),version=version,status="candidate",manifest=dump({"version":version}))
        def drain():
            for _ in range(12):
                with engine().connect() as conn:
                    reconcile(DB(conn),dispatch)
                queues=[Queue(name,connection=redis()) for name in ("score","reports")]
                if not any(len(q) for q in queues):
                    return
                SimpleWorker(queues,connection=redis()).work(burst=True)
            self.fail("task queue did not drain")
        fake=dict(status="scored",label="positive",confidence=.8,language="en",
            probabilities=dict(positive=.8,neutral=.1,negative=.1),low_confidence=False)
        try:
            with patch("backend.ingest.active",return_value={"version":version}), \
                 patch("backend.models_api.available",return_value=version), \
                 patch("backend.models_api.infer",return_value=[fake]), \
                 patch.dict(os.environ,REPORT_SECRET=uid()):
                csv=b"text,published_at\nhello,2025-02-02\nhello,2025-02-03\n"
                result=client.post(prefix+"/imports",headers=headers,data={"title":"Test"},files={"file":("rows.csv",csv)})
                self.assertEqual(result.status_code,201,result.text)
                path=prefix+"/imports/"+result.json()["id"]
                client.patch(path+"/mapping",headers=headers,json=dict(text="text",published_at="published_at"))
                submit=client.post(path+"/commit",headers=headers|{"Idempotency-Key":uid()})
                self.assertEqual(submit.status_code,202,submit.text)
                run=submit.json()
                drain()
                result=client.get(prefix+"/runs/"+run["id"]+"/summary",headers=headers)
                self.assertEqual(result.status_code,200,result.text)
                self.assertEqual(result.json()["scored"],2)
                with engine().connect() as conn:
                    persisted=DB(conn).one("""SELECT count(*) AS n FROM predictions
                        WHERE run_id=:r AND label='positive' AND model_version=:v""",r=run["id"],v=version)
                self.assertEqual(persisted["n"],result.json()["counts"]["positive"])
                self.assertEqual(client.get(prefix+"/dashboard?range=all",headers=headers).json()["comments_analyzed"],2)
                items=client.get(prefix+"/videos/"+run["video_id"]+"/comments?language=en&limit=1",headers=headers).json()
                self.assertEqual(items["next_cursor"],"1")
                pid=items["items"][0]["prediction"]["id"]
                self.assertEqual(client.post(prefix+f"/predictions/{pid}/feedback",headers=headers,json=dict(suggested_label="neutral")).status_code,201)
                report=client.post(prefix+"/reports",headers=headers|{"Idempotency-Key":uid()},json=dict(kind="pdf_summary",run_ids=[run["id"]]))
                drain()
                url=client.get(prefix+"/reports/"+report.json()["id"]+"/download",headers=headers).json()["url"]
                pdf=client.get(url)
                self.assertTrue(pdf.content.startswith(b"%PDF-"))
                self.assertEqual(pdf.headers["content-disposition"],"attachment; filename=creator-insights-"+report.json()["id"]+".pdf")
                import csv as csv_module
                import io
                report=client.post(prefix+"/reports",headers=headers|{"Idempotency-Key":uid()},
                                   json=dict(kind="csv_comments",run_ids=[run["id"]]))
                self.assertEqual(report.status_code,202)
                drain()
                url=client.get(prefix+"/reports/"+report.json()["id"]+"/download",headers=headers).json()["url"]
                content=client.get(url)
                self.assertEqual(content.status_code,200)
                first=client.get(prefix+"/reports?limit=1&include_total=true",headers=headers).json()
                self.assertEqual(first["total"],2)
                self.assertEqual(first["items"][0]["size_bytes"],len(content.content))
                older=client.get(prefix+"/reports?cursor="+first["next_cursor"],headers=headers).json()
                self.assertEqual(older["items"][0]["kind"],"pdf_summary")
                self.assertEqual(older["items"][0]["size_bytes"],len(pdf.content))
                self.assertEqual(content.headers["content-disposition"],"attachment; filename=creator-insights-"+report.json()["id"]+".csv")
                rows=list(csv_module.DictReader(io.StringIO(content.content.decode("utf-8-sig"))))
                self.assertEqual([row["label"] for row in rows],["positive","positive"])
                self.assertEqual(client.get(prefix+"/reports/"+report.json()["id"],headers=headers).status_code,200)
                review_path=prefix+"/admin/feedback"
                self.assertEqual(client.get(review_path,headers=headers).status_code,403)
                with engine().begin() as conn:
                    DB(conn).query("UPDATE users SET role='admin' WHERE email=:e",e=email)
                reviews=client.get(review_path,headers=headers)
                self.assertEqual(reviews.status_code,200,reviews.text)
                review=next(row for row in reviews.json()["items"] if row["prediction_id"]==pid)
                decision=client.patch(review_path+"/"+str(review["id"]),headers=headers,json={"status":"accepted"})
                self.assertEqual(decision.status_code,200,decision.text)
                self.assertEqual(decision.json()["status"],"accepted")
                self.assertEqual(client.delete(prefix+f"/predictions/{pid}/feedback",headers=headers).status_code,204)
                with engine().connect() as conn:
                    self.assertFalse(DB(conn).one("SELECT id FROM feedback WHERE prediction_id=:p",p=pid))
        finally:
            response=client.request("DELETE",prefix+"/me",headers=headers,json={"email":email})
            self.assertEqual(response.status_code,204,response.text)
            with engine().begin() as conn:
                DB(conn).query("DELETE FROM model_versions WHERE version=:v",v=version)

    def test_real_import_rq(self):
        from rq import SimpleWorker,Queue
        from backend.worker import reconcile,dispatch
        client=TestClient(app,base_url="https://testserver")
        email=uid()+"@example.org"
        response=client.post(prefix+"/auth/register",json=dict(email=email,display_name="Integration",password=uid()))
        self.assertEqual(response.status_code,200,response.text)
        headers={"Authorization":"Bearer "+response.json()["access_token"]}
        response=client.post(prefix+"/imports",headers=headers,data={"title":"Fixture"},files={"file":("a.csv",b"text\nhello\n")})
        self.assertEqual(response.status_code,201,response.text)
        path=prefix+"/imports/"+response.json()["id"]
        self.assertEqual(client.patch(path+"/mapping",headers=headers,json={"text":"text"}).status_code,200)
        run=client.post(path+"/commit",headers=headers|{"Idempotency-Key":uid()}).json()
        queue=Queue("score",connection=redis())
        with engine().connect() as conn:
            db=DB(conn)
            reconcile(db,dispatch)
            self.assertEqual(len(queue),1)
            queue.empty()
            # Preserve the redispatch check and exercise the admin recovery route on PostgreSQL.
            db.query("UPDATE users SET role='admin' WHERE email=:e",e=email)
            conn.commit()
            result=client.post(prefix+"/admin/runs/"+run["id"]+"/requeue",headers=headers)
            self.assertEqual(result.status_code,202,result.text)
            self.assertIsNone(db.one("SELECT heartbeat FROM tasks WHERE run_id=:r",r=run["id"])["heartbeat"])
            db.query("UPDATE tasks SET heartbeat=NULL WHERE run_id=:r",r=run["id"])
            conn.commit()
            reconcile(db,dispatch)
            self.assertEqual(len(queue),1)
        SimpleWorker([queue],connection=redis()).work(burst=True)
        state=client.get(prefix+"/runs/"+run["id"],headers=headers).json()
        self.assertEqual(state["error_code"],"MODEL_UNAVAILABLE")
        self.assertEqual(client.post(prefix+"/admin/runs/"+run["id"]+"/requeue",headers=headers).status_code,409)
        self.assertEqual(client.get("/metrics",headers=headers).status_code,200)
        vid=prefix+"/videos/"+run["video_id"]
        self.assertEqual(client.delete(vid,headers=headers).status_code,204)
        self.assertEqual(client.get(prefix+"/videos",headers=headers).json()["items"],[])
        self.assertEqual(client.post(vid+"/restore",headers=headers).status_code,200)
        self.assertEqual(client.get(vid,headers=headers).json()["latest_run"]["id"],run["id"])
        self.assertEqual(client.request("DELETE",prefix+"/me",headers=headers,json={"email":email}).status_code,204)
