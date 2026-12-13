from unittest.mock import patch
import json
import os
import httpx
from backend.core import prefix,uid,now
from backend.worker import execute
from .test_api import Fixture

class Recorded(Fixture):
    def test_without_grant(self):
        with patch("backend.youtube.httpx.get") as network:
            data=self.client.post(prefix+"/videos/validate",headers=self.a,json={"urls":["AbcD_123-45"]})
            self.assertEqual(data.json()["results"][0]["reason_code"],"POLICY_REQUIRED")
            network.assert_not_called()

    def test_pages_quota_and_retry(self):
        user=self.client.get(prefix+"/me",headers=self.a).json()["id"]
        key="AbcD_123-45"
        self.enterContext(patch.dict(os.environ,YOUTUBE_APPROVED="true",YOUTUBE_API_KEY="fixture",
            YT_RETENTION_DAYS="3",YT_GRANTS=json.dumps({user:[key]})))
        self.db.insert("model_versions",id=uid(),version="fixture",manifest='{}',status="active")
        self.db.conn.commit()
        def page(ids,token=None):
            return httpx.Response(200,json=dict(nextPageToken=token,items=[dict(snippet=dict(topLevelComment=dict(
                id=i,snippet=dict(textDisplay="repeated",publishedAt="2024-01-01T00:00:00Z")))) for i in ids]))
        responses=[
            httpx.Response(200,json=dict(items=[dict(snippet=dict(title="Fixture",channelTitle="Fixture",publishedAt="2023-01-01T00:00:00Z"))])),
            page(["c1","c2"],"page2"),
            httpx.Response(403,json={"error":{"errors":[{"reason":"quotaExceeded"}]}}),
            page(["c2","c3"])]
        network=self.enterContext(patch("backend.youtube.httpx.get",side_effect=responses))
        data=self.client.post(prefix+"/videos",headers=self.a|{"Idempotency-Key":uid()},json=dict(urls=[key],analyze=True))
        run=data.json()["results"][0]["run_id"]
        task=self.db.one("SELECT id FROM tasks WHERE run_id=:r",r=run)["id"]
        for _ in range(3):
            execute(self.db,task)
        url=prefix+"/runs/"+run
        self.assertEqual(self.client.get(url,headers=self.a).json()["status"],"paused_quota")
        self.client.post(url+"/retry",headers=self.a)
        execute(self.db,task)
        result=self.client.get(url,headers=self.a).json()
        self.assertEqual(result["progress"]["collected"],3)
        self.assertEqual(network.call_args.kwargs["params"]["pageToken"],"page2")
        self.assertEqual(self.db.one("SELECT units FROM youtube_quota_usage WHERE owner='*'")["units"],4)

    def test_async_and_expiry(self):
        self.enterContext(patch("backend.models_api.available",return_value="fixture"))
        fake=dict(status="unsupported_language",label=None,confidence=None,probabilities=None,low_confidence=False)
        self.enterContext(patch("backend.models_api.infer",return_value=[fake]))
        headers=self.a|{"Idempotency-Key":uid()}
        path=prefix+"/predict/jobs"
        body={"texts":["ខ្មែរ"]}
        key=self.client.post(path,headers=headers,json=body).json()["id"]
        self.assertEqual(self.client.post(path,headers=headers,json=body).json()["id"],key)
        execute(self.db,key)
        url=path+"/"+key
        self.assertEqual(self.client.get(url,headers=self.b).status_code,404)
        result=self.client.get(url,headers=self.a).json()
        self.assertEqual(result["items"]["items"][0]["status"],"unsupported_language")
        self.assertEqual(result["status"],"completed")
        self.db.update("tasks",key,expires_at=now(hours=-1))
        self.db.conn.commit()
        self.assertEqual(self.client.get(url,headers=self.a).status_code,404)
