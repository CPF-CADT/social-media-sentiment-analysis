from unittest.mock import patch
import os
import unittest
from backend.core import prefix,uid,now,dump
from .test_api import Fixture
from backend.topics import cluster
from backend.analytics import trend

class Analytics(unittest.TestCase):
    def test_keywords(self):
        rows=[dict(id=i,body="lighting setup" if i<10 else "sound microphone",confidence=.8,label="neutral") for i in range(20)]
        groups=cluster(rows,[[1.,0.]]*10+[[0.,1.]]*10,10)
        self.assertEqual(sorted(i["size"] for i in groups),[10,10])
        self.assertTrue(all(len(i["evidence_comment_ids"])==5 for i in groups))

    def test_trend(self):
        rows=[dict(published_at="2024-01-07T19:00:00+00:00",label="positive",confidence=.9),
              dict(published_at=None,label="negative",confidence=.8)]
        result=trend(rows,"week")
        self.assertEqual(result["points"][0]["bucket_start"][:10],"2024-01-01")
        self.assertEqual(result["coverage"],dict(total=2,with_timestamp=1))

    def test_evaluation_math(self):
        from ml.evaluate import metrics
        labels=["negative","positive","neutral","neutral"]
        annotations=[dict(a=k,b=k,label=k) for k in labels]
        predictions=[dict(status="scored",label=k,confidence=.75) for k in labels[:3]+["positive"]]
        result,kappa=metrics(annotations,predictions)
        self.assertAlmostEqual(result["accuracy"],.75)
        self.assertEqual(kappa,1)
        self.assertTrue(result["accuracy_ci_low"]<.75<result["accuracy_ci_high"])

class Controls(Fixture):
    def test_candidate_switch_and_rollback(self):
        # Controlled in-memory fixture only. Nothing enters the runtime registry.
        self.db.query("UPDATE users SET role='admin' WHERE display_name='first'")
        manifests={}
        for v in ('fixture-a','fixture-b'):
            info=dict(version=v,artifact_sha256=v,manifest_sha256=v,library_versions={'test':'1'},
                      pretrained={'test':v},training_dataset_sha256=v,snapshot_sha256=v,research_sha256=v)
            manifests[v]=info
            self.db.insert("model_versions",id=v,version=v,manifest=dump(info),status="candidate")
        self.db.conn.commit()
        def switch(v):
            return self.client.post(prefix+'/admin/models/'+v+'/activate',headers=self.a,json={})
        with patch.dict(os.environ,ALLOW_OVERRIDE='false'),patch('backend.models_api.remote') as resident:
            self.assertEqual(switch('fixture-a').status_code,409)
            # Simulate a prior successful qualification without writing any evaluation.
            from backend import models_api
            describe=models_api.describe
            def qualified(db,m):
                return describe(db,m)|dict(target_verified=True)
            with patch('backend.models_api.describe',side_effect=qualified):
                resident.return_value=manifests['fixture-a']
                self.assertEqual(switch('fixture-a').status_code,200)
                self.assertEqual(switch('fixture-b').status_code,503)
                self.assertEqual(models_api.active(self.db)['version'],'fixture-a')
                for v in ('fixture-b','fixture-a'):
                    resident.return_value=manifests[v]
                    self.assertEqual(switch(v).status_code,200)
                    self.assertEqual(models_api.active(self.db)['version'],v)
            self.assertEqual(len(self.db.query("SELECT * FROM audit_log WHERE action='activate'")),3)
            self.assertEqual(len(self.db.query("SELECT * FROM model_versions WHERE status='retired'")),1)

    def test_admin_gate_and_audit(self):
        key=uid()
        self.db.query("UPDATE users SET role='admin' WHERE display_name='first'")
        self.db.insert("model_versions",id=key,version="test",manifest=dump({"version":"test"}),status="candidate")
        self.db.conn.commit()
        path=prefix+"/admin/models/"+key+"/activate"
        self.assertEqual(self.client.post(path,headers=self.a,json={}).status_code,409)
        with patch.dict(os.environ,APP_ENV="production",ALLOW_OVERRIDE="true"):
            rejected=self.client.post(path,headers=self.a,json=dict(override_reason="Isolated test of gate behavior"))
            self.assertEqual(rejected.status_code,409)
            self.assertFalse(self.db.one("SELECT * FROM model_versions WHERE status='active'"))
        with patch.dict(os.environ,APP_ENV="test",ALLOW_OVERRIDE="true"),patch("backend.models_api.check"):
            result=self.client.post(path,headers=self.a,json=dict(override_reason="Isolated test of gate behavior"))
            self.assertEqual(result.status_code,200,result.text)
            self.assertFalse(result.json()["model"]["target_verified"])
            self.assertEqual(self.client.post(prefix+"/predict",headers=self.a,json={"text":"hello"}).status_code,503)
            self.assertTrue(self.db.one("SELECT * FROM audit_log WHERE action='activate'"))

    def test_import_size(self):
        r=self.client.post(prefix+"/imports",headers=self.a|{"Content-Length":"12000000"})
        self.assertEqual(r.status_code,413)

    def test_delete(self):
        response=self.client.request("DELETE",prefix+"/me",headers=self.a,json={"email":"second@example.org"})
        self.assertEqual(response.status_code,422)
        response=self.client.request("DELETE",prefix+"/me",headers=self.a,json={"email":"first@example.org"})
        self.assertEqual(response.status_code,204)
        self.assertEqual(self.client.get(prefix+"/me",headers=self.a).status_code,401)
        self.assertEqual(self.client.get(prefix+"/me",headers=self.b).status_code,200)

    def test_concurrency(self):
        user=self.client.get(prefix+"/me",headers=self.a).json()["id"]
        for i in range(4):
            vid=uid()
            self.db.insert("videos",id=vid,user_id=user,source="csv_dataset",title="Fixture",added_at=now())
            self.db.conn.commit()
            path=prefix+"/videos/"+vid+"/runs"
            headers=self.a|{"Idempotency-Key":uid()}
            first=self.client.post(path,headers=headers,json=dict(mode="full"))
            self.assertEqual(first.status_code,202 if i<3 else 429)
            if i==0:
                self.assertEqual(self.client.post(path,headers=headers,json=dict(mode="incremental")).status_code,409)
                duplicate=self.client.post(path,headers=self.a|{"Idempotency-Key":uid()},json=dict(mode="full"))
                self.assertEqual(duplicate.json()["id"],first.json()["id"])
