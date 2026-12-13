import json
from pathlib import Path
import unittest
from fastapi.testclient import TestClient
from backend.main import app
from backend.core import prefix
from . import test_api

class Contract(test_api.Fixture):
    def test_schema(self):
        spec=json.loads(Path("contracts/openapi.json").read_text())
        self.assertEqual(spec,app.openapi())
        client=TestClient(app)
        for path,methods in spec["paths"].items():
            self.assertTrue(path=="/metrics" or path.count(prefix)==1)
            for method,op in methods.items():
                with self.subTest(path=path,method=method):
                    self.assertIn("422",op["responses"])
                    if not path.startswith((prefix+"/health",prefix+"/auth")) and not path.endswith("/file"):
                        self.assertIn("security",op)
                        res=client.request(method,path.replace("{id}","1"))
                        self.assertEqual(res.status_code,401,res.text)
                        self.assertEqual(res.headers["x-request-id"],res.json()["error"]["request_id"])

class Admin(test_api.Fixture):
    def test_roles(self):
        for path in ("models","users","overview","runs","feedback"):
            self.assertEqual(self.client.get(prefix+"/admin/"+path,headers=self.a).status_code,403)
        self.db.query("UPDATE users SET role='admin' WHERE display_name='first'")
        self.db.conn.commit()
        users=self.client.get(prefix+"/admin/users",headers=self.a).json()["items"]
        self.assertEqual(len(users),2)
        path=prefix+"/admin/users/"
        for i,code in enumerate([409,200]):
            r=self.client.patch(path+users[i]["id"],headers=self.a,json={"status":"disabled"})
            self.assertEqual(r.status_code,code,r.text)
        self.assertEqual(self.client.get(prefix+"/me",headers=self.b).status_code,401)

    def test_health_model(self):
        self.assertFalse(self.client.get(prefix+"/model",headers=self.a).json()["target_verified"])
        res=self.client.post(prefix+"/predict",headers=self.a,json={"text":"hello"})
        self.assertEqual(res.status_code,503)
        self.assertEqual(res.json()["error"]["code"],"MODEL_UNAVAILABLE")
        self.assertEqual(self.client.post(prefix+"/predict",headers=self.a,json={"text":"x"*5001}).status_code,422)
