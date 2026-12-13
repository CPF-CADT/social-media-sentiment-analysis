from unittest.mock import patch
import os
from . import test_ingest
from backend.core import prefix,uid
from backend.worker import execute
from backend.analytics import aggregate
from backend.reports import safe
from unittest import TestCase

class Math(TestCase):
    def test_uncertainty(self):
        rows=[dict(status=k,label=None,confidence=None) for k in ("unsupported_language","unscorable_empty","error")]
        result=aggregate(rows)
        self.assertEqual(result["counts"]["unscorable"],2)
        self.assertIsNone(result["shares"]["neutral"])
        for cell in ("=1"," @test","-2","+3","\t1","\rhello"):
            self.assertTrue(safe(cell).startswith("'"))

class Flow(test_ingest.ImportFixture):
    def drain(self):
        for _ in range(12):
            task=self.db.one("SELECT id FROM tasks WHERE status='queued'")
            if not task:
                return
            execute(self.db,task["id"])
        self.fail("worker loop")

    def test_flow(self):
        self.db.insert("model_versions",id=uid(),version="test-double",status="active",manifest='{"version":"test-double"}')
        self.db.conn.commit()
        fake=dict(label="positive",confidence=.75,status="scored",low_confidence=False,probabilities=dict(positive=.75,negative=.1,neutral=.15))
        self.enterContext(patch("backend.models_api.available",return_value="test-double"))
        self.enterContext(patch("backend.models_api.infer",side_effect=lambda v,texts,t:[fake]*len(texts)))
        self.enterContext(patch.dict(os.environ,REPORT_SECRET="x"*32))
        run=self.create_run()
        self.drain()
        path=prefix+"/runs/"+run["id"]
        data=self.client.get(path+"/summary",headers=self.a)
        self.assertEqual(data.status_code,200,data.text)
        self.assertEqual(data.json()["scored"],3)
        self.assertEqual(self.client.get(path+"/trend",headers=self.a).json()["coverage"]["with_timestamp"],1)
        video=prefix+"/videos/"+run["video_id"]
        items=self.client.get(video+"/comments?sentiment=positive&limit=2",headers=self.a).json()
        self.assertEqual(items["next_cursor"],"2")
        pid=str(items["items"][0]["prediction"]["id"])
        link=prefix+"/predictions/"+pid+"/feedback"
        for headers,code in [(self.b,404),(self.a,201)]:
            self.assertEqual(self.client.post(link,headers=headers,json={"suggested_label":"neutral"}).status_code,code)
        rerun=self.client.post(video+"/runs",headers=self.a|{"Idempotency-Key":uid()},json={"mode":"full"}).json()
        self.drain()
        self.assertEqual(data.json(),self.client.get(path+"/summary",headers=self.a).json())
        compare=prefix+"/compare?run_ids="+run["id"]+","+rerun["id"]
        self.assertEqual(self.client.get(compare,headers=self.a).status_code,200)
        self.assertEqual(self.client.get(compare,headers=self.b).status_code,404)
        compared=self.client.get(compare,headers=self.a).json()
        self.assertEqual(compared["recommendations"],[])
        for item in compared["items"]:
            count=self.db.one("SELECT count(*) AS n FROM predictions WHERE run_id=:r AND label='positive'",r=item["run_id"])
            self.assertEqual(item["summary"]["counts"]["positive"],count["n"])
        self.assertEqual(self.client.get(path+"/recommendations",headers=self.a).json()["items"],[])
        self.assertEqual(self.client.post(path+"/topics",headers=self.a).status_code,202)
        self.drain()
        self.assertEqual(self.client.get(path+"/topics",headers=self.a).json()["status"],"insufficient_data")
        self.assertEqual(self.client.delete(link,headers=self.b).status_code,404)
        self.assertEqual(self.client.delete(link,headers=self.a).status_code,204)
        report=self.client.post(prefix+"/reports",headers=self.a|{"Idempotency-Key":uid()},json=dict(kind="csv_comments",run_ids=[run["id"]])).json()
        self.drain()
        url=self.client.get(prefix+"/reports/"+report["id"]+"/download",headers=self.a).json()["url"]
        self.assertEqual(self.client.get(url).status_code,404)
        self.client.post(prefix+"/auth/login",json=dict(email="first@example.org",password="test-only-password"))
        self.assertIn("'=2+2",self.client.get(url).text)
        for suffix in ("","/trend","/summary","/events","/topics","/recommendations"):
            self.assertEqual(self.client.get(path+suffix,headers=self.b).status_code,404)
        self.assertEqual(self.client.get(prefix+"/dashboard?range=all",headers=self.a).json()["comments_analyzed"],3)
        from backend.core import now
        from backend.worker import erase_comments
        self.db.update("tasks",report["id"],expires_at=now(minutes=-1))
        self.db.conn.commit()
        self.assertEqual(self.client.get(url).status_code,404)
        erase_comments(self.db,self.db.owned("videos",run["video_id"],self.user),[items["items"][0]["id"]])
        self.db.conn.commit()
        self.assertEqual(self.client.get(path,headers=self.a).status_code,404)
        self.assertEqual(self.client.get(prefix+"/reports/"+report["id"],headers=self.a).status_code,404)
