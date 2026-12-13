import unittest
from backend import ingest,youtube
from backend.core import prefix,uid,now,digest
from . import test_api

class Sources(unittest.TestCase):
    def test_hosts(self):
        key="AbcD_123-45"
        for path in ("live/","embed/","shorts/","watch?v="):
            self.assertEqual(youtube.canonical("https://youtube.com/"+path+key),key)
        self.assertIsNone(youtube.canonical("https://youtube.com.evil/watch?v="+key))

    def test_mapping(self):
        raw=b"\xef\xbb\xbftext,id\nhello,a\nhello,a\nhello,b\n,c\n"
        rows,counts=ingest.mapped(dict(payload=raw,fingerprint=digest(raw)),ingest.s.Mapping(text="text",comment_id="id"))
        self.assertEqual((len(rows),counts["invalid_rows"],counts["duplicate_rows"]),(2,1,1))

class ImportFixture(test_api.Fixture):
    def check_recovery(self):
        from backend.worker import reconcile,execute
        run=self.create_run()
        tasks=[]
        dispatch=lambda queue,key: tasks.append(key)
        reconcile(self.db,dispatch)
        self.assertEqual(len(tasks),1)
        self.db.update("tasks",tasks[0],status="running",lease="lost",heartbeat=now(minutes=-6))
        reconcile(self.db,dispatch)
        self.assertEqual(tasks[0],tasks[1])
        execute(self.db,tasks[1])
        result=self.client.get(prefix+"/runs/"+run["id"],headers=self.a).json()
        self.assertEqual(result["error_code"],"MODEL_UNAVAILABLE")

    def create_run(self):
        raw=b"text,published_at\nhello,2020-02-01\nhello,\n=2+2,\n"
        key=uid()
        self.user=self.client.get(prefix+"/me",headers=self.a).json()["id"]
        self.db.insert("imports",id=key,user_id=self.user,title="Test fixture",fingerprint=digest(raw),
                       payload=raw,expires_at=now(hours=1))
        self.db.conn.commit()
        path=prefix+"/imports/"+key
        body={"text":"text","published_at":"published_at"}
        self.assertEqual(self.client.patch(path+"/mapping",headers=self.b,json=body).status_code,404)
        self.assertEqual(self.client.patch(path+"/mapping",headers=self.a,json=body).json()["valid_rows"],3)
        headers=self.a|{"Idempotency-Key":uid()}
        first=self.client.post(path+"/commit",headers=headers)
        self.assertEqual(first.status_code,202,first.text)
        self.assertEqual(first.json(),self.client.post(path+"/commit",headers=headers).json())
        return first.json()

class Imports(ImportFixture):
    def test_recovery_and_missing_model(self):
        self.check_recovery()

    def test_cancel(self):
        run=self.create_run()
        path=prefix+"/runs/"+run["id"]
        self.assertEqual(self.client.get(path,headers=self.b).status_code,404)
        self.assertEqual(self.client.post(path+"/cancel",headers=self.a).json()["status"],"cancelled")
        self.assertIsNone(self.client.get(prefix+"/videos/"+run["video_id"],headers=self.a).json()["summary"])
