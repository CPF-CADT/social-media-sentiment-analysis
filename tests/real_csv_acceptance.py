"""Run explicitly on disposable migrated services with an approved CSV and a resident model."""
import csv
import hashlib
import io
import json
import os
import time
from collections import Counter
from pathlib import Path

from fastapi.testclient import TestClient
from backend.core import DB, engine, prefix, uid
from backend.main import app
from backend.models_api import active, check


def test_authorized_csv():
    assert os.environ["APP_ENV"] == "test"
    assert os.environ["APP_MODE"] == "production"
    assert os.environ["YOUTUBE_APPROVED"] == "false"
    data = Path(os.environ["ACCEPTANCE_CSV"]).read_bytes()
    assert hashlib.sha256(data).hexdigest() == os.environ["APPROVED_CSV_SHA256"]
    with engine().connect() as connection:
        model = active(DB(connection))
        assert model and model["version"] == os.environ["ACCEPTANCE_VERSION"]
        check(model)
    email = uid()+"@example.org"
    client = TestClient(app, base_url="https://testserver")

    def call(method, path, **kwargs):
        response = client.request(method, prefix+path, **kwargs)
        response.raise_for_status()
        return response.json()

    def wait(path, expected):
        deadline = time.monotonic()+900
        while time.monotonic()<deadline:
            state = call("GET",path)["status"]
            if state == expected:
                return
            assert state not in ("failed","cancelled","canceled","expired")
            time.sleep(2)
        raise TimeoutError(path)

    auth = call("POST","/auth/register",json=dict(email=email,password=uid(),display_name="Acceptance"))
    client.headers["Authorization"]="Bearer "+auth["access_token"]
    try:
        upload = call("POST","/imports",files={"file":("authorized.csv",data)},data={"title":"Acceptance"})
        path = "/imports/"+upload["id"]
        counts = call("PATCH",path+"/mapping",json=json.loads(os.environ["ACCEPTANCE_MAPPING"]))
        assert counts["valid_rows"]>0 and not counts["invalid_rows"] and not counts["duplicate_rows"]
        headers={"Idempotency-Key":uid()}
        run = call("POST",path+"/commit",headers=headers)
        assert call("POST",path+"/commit",headers=headers)["id"] == run["id"]
        rid = run["id"]
        wait("/runs/"+rid,"completed")
        with engine().connect() as connection:
            rows = DB(connection).query("SELECT * FROM predictions WHERE run_id=:r",r=rid)
        assert len(rows)==counts["valid_rows"]
        assert all(row["model_version"]==model["version"] and row["status"]!="error" for row in rows)
        labels=Counter(row["label"] for row in rows if row["status"]=="scored")
        assert labels
        summary=call("GET",f"/runs/{rid}/summary")
        assert summary["total"]==len(rows) and summary["scored"]==sum(labels.values())
        for label in ("positive","neutral","negative"):
            assert summary["counts"][label]==labels[label]
        assert call("GET","/dashboard?range=all")["comments_analyzed"]==summary["scored"]
        video="/videos/"+run["video_id"]
        assert call("GET",video)["summary"]["scored"]==summary["scored"]
        label=next(iter(labels))
        page=call("GET",video+"/comments",params={"sentiment":label})
        assert all(item["prediction"]["label"]==label for item in page["items"])
        pid=page["items"][0]["prediction"]["id"]
        suggestion="neutral" if label!="neutral" else "positive"
        call("POST",f"/predictions/{pid}/feedback",json={"suggested_label":suggestion})
        for kind in ("csv_comments","pdf_summary"):
            job=call("POST","/reports",headers={"Idempotency-Key":uid()},json=dict(kind=kind,run_ids=[rid]))
            report="/reports/"+job["id"]
            wait(report,"ready")
            response=client.get(call("GET",report+"/download")["url"])
            response.raise_for_status()
            if kind=="csv_comments":
                assert len(list(csv.reader(io.StringIO(response.content.decode("utf-8-sig")))))==len(rows)+1
            else:
                assert response.content.startswith(b"%PDF-") and response.content.rstrip().endswith(b"%%EOF")
        print(json.dumps(dict(version=model["version"],total=len(rows),counts=labels)))
    finally:
        client.request("DELETE",prefix+"/me",json=dict(email=email)).raise_for_status()
        client.close()
