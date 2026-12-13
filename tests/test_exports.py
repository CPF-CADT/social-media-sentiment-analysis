import importlib.util
import unittest
from unittest.mock import patch
from backend.core import uid, prefix, dump
from backend.worker import execute
from .test_api import Fixture

@unittest.skipUnless(importlib.util.find_spec("multipart") and importlib.util.find_spec("reportlab"), "requires serving dependencies")
class ExportFlow(Fixture):
    def test_invalid_uploads(self):
        for name,raw in [("bad.exe",b"text\nhello"),("bad.csv",b"text,text\na,b"),
                         ("binary.csv",b"text\na\0b"),("empty.csv",b""),
                         ("broken.csv",b'text\n"unclosed')]:
            with self.subTest(name=name,raw=raw):
                result=self.client.post(prefix+"/imports",headers=self.a,data={"title":"Reject"},
                                        files={"file":(name,raw)})
                self.assertEqual(result.status_code,422)
        self.assertFalse(self.db.query("SELECT * FROM imports"))

    def test_multipart_pdf_retry(self):
        self.db.insert("model_versions",id=uid(),version="fixture",status="active",manifest=dump({"version":"fixture"}))
        self.db.conn.commit()
        response=self.client.post(prefix+"/imports",headers=self.a,data={"title":"Example"},files={"file":("reviews.csv",b"text\nA test comment\n")})
        self.assertEqual(response.status_code,201,response.text)
        path=prefix+"/imports/"+response.json()["id"]
        self.assertEqual(self.client.patch(path+"/mapping",headers=self.a,json={"text":"text"}).status_code,200)
        run=self.client.post(path+"/commit",headers=self.a|{"Idempotency-Key":uid()}).json()
        self.enterContext(patch("backend.models_api.available",return_value="fixture"))
        def drain():
            for _ in range(10):
                task=self.db.one("SELECT * FROM tasks WHERE status='queued'")
                if not task:
                    return
                execute(self.db,task["id"])
            self.fail("queue did not drain")
        with patch("backend.models_api.infer",return_value=[dict(status="error",label=None,confidence=None,probabilities=None)]):
            drain()
        self.assertEqual(self.client.get(prefix+"/runs/"+run["id"],headers=self.a).json()["status"],"failed")
        result=self.client.post(prefix+"/runs/"+run["id"]+"/retry",headers=self.a)
        self.assertEqual(result.status_code,202,result.text)
        retry=result.json()
        self.assertNotEqual(retry["id"],run["id"])
        with patch("backend.models_api.infer",return_value=[dict(status="scored",label="neutral",confidence=.7,
                probabilities=dict(positive=.1,negative=.2,neutral=.7),language="en")]):
            drain()
        report=self.client.post(prefix+"/reports",headers=self.a|{"Idempotency-Key":uid()},
            json=dict(kind="pdf_summary",run_ids=[retry["id"]]))
        self.assertEqual(report.status_code,202,report.text)
        drain()
        task=self.db.one("SELECT * FROM tasks WHERE id=:i",i=report.json()["id"])
        self.assertEqual(task["status"],"ready")
        self.assertTrue(task["content"].startswith(b"%PDF-"))
