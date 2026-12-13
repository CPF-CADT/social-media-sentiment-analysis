import os
import sqlite3
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.core import DB,database,prefix
from backend.main import app

class LocalDB(DB):
    """Explicit single-connection SQL test double. Does not test PG locking."""
    def query(self,sql,**args):
        if sql.startswith("LOCK TABLE "):
            return []
        return [dict(r) for r in self.conn.execute(sql.replace(" FOR UPDATE",""),args)]

    def bulk(self,table,rows):
        for row in rows:
            self.insert(table,**row)

class Fixture(unittest.TestCase):
    def setUp(self):
        conn=sqlite3.connect(":memory:",check_same_thread=False)
        conn.row_factory=sqlite3.Row
        self.addCleanup(conn.close)
        sql=Path("backend/migrations/versions/initial.sql").read_text()
        conn.execute("PRAGMA foreign_keys=ON")
        for statement in sql.split(";"):
            if statement.strip() and "ALTER TABLE" not in statement:
                conn.execute(statement.replace("bigint GENERATED ALWAYS AS IDENTITY","integer"))
        self.db=LocalDB(conn)
        def override():
            with conn:
                yield self.db
        app.dependency_overrides[database]=override
        self.addCleanup(app.dependency_overrides.clear)
        self.enterContext(patch("backend.auth.limit"))
        self.enterContext(patch.dict(os.environ,ORIGIN="https://testserver"))
        self.client=TestClient(app,base_url="https://testserver")
        self.csrf={"Origin":"https://testserver","X-CSRF":"1"}
        self.a=self.signup("first")
        self.b=self.signup("second")

    def signup(self,name):
        r=self.client.post(prefix+"/auth/register",json=dict(email=name+"@example.org",display_name=name,password="test-only-password"))
        self.assertEqual(r.status_code,200,r.text)
        self.assertNotIn("password",r.text)
        return {"Authorization":"Bearer "+r.json()["access_token"]}

class API(Fixture):
    def test_rotation(self):
        old=self.client.cookies.get("refresh")
        path=prefix+"/auth/refresh"
        self.assertEqual(self.client.post(path).status_code,403)
        r=self.client.post(path,headers=self.csrf)
        self.assertEqual(r.status_code,200,r.text)
        self.client.cookies.clear()
        self.client.cookies.set("refresh",old)
        self.assertEqual(self.client.post(path,headers=self.csrf).status_code,401)
        token=r.json()["access_token"]
        self.assertEqual(self.client.get(prefix+"/me",headers={"Authorization":"Bearer "+token}).status_code,401)

    def test_isolation(self):
        path=prefix+"/me/settings"
        r=self.client.patch(path,json={"confidence_threshold":.85},headers=self.a)
        self.assertEqual(r.json()["confidence_threshold"],.85)
        self.assertEqual(self.client.get(path,headers=self.b).json()["confidence_threshold"],.6)
        self.assertEqual(self.client.get(path).status_code,401)
