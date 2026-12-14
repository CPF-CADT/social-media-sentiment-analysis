"""Run from the project root on the Linux Compose host. Journal alerts contain no payloads."""
import json
import os
import re
import shutil
import subprocess
import time
import urllib.request
from pathlib import Path

def compose(*args, stdin=None):
    return subprocess.run(["docker","compose",*args],input=stdin,capture_output=True,
                          text=True,timeout=40,check=True).stdout

def check():
    alerts=[]
    start=time.monotonic()
    with urllib.request.urlopen(os.environ["ORIGIN"]+"/api/v1/health", timeout=10) as response:
        state=json.load(response)
    if time.monotonic()-start>2:
        alerts.append("slow-health")
    for k in ("database","redis","reconciler","inference"):
        if state["checks"].get(k)!="ok":
            alerts.append(k)
    if not state["analysis_ready"] or state["checks"]["verification"]!="verified" or state["model_version"]!=os.environ["MODEL_VERSION"]:
        alerts.append("model")
    for k in ("score","reports","collect","topics"):
        if state["workers"].get(k)!="ok":
            alerts.append("worker-"+k)
    data=json.loads(compose("exec","-T","api","python","/srv/start.py","app","python","-",stdin="""
from backend.core import engine, DB, dump
from backend.ops import overview
with engine().connect() as c:
    print(dump(overview(DB(c),None)))
"""))
    for q in data["queues"]:
        if q["depth"]>100 or (q["oldest_age_seconds"] or 0)>300:
            alerts.append("backlog-"+q["name"])
    if data["failures_24h"]["total"]:
        alerts.append("failed-runs-24h")
    if (data["inference_latency_ms"]["p95"] or 0)>5000:
        alerts.append("slow-inference")
    logs=compose("logs","--since=5m","--no-color","api")
    if any(float(x)>5000 for x in re.findall(r'"elapsed_ms":\s*([0-9.]+)',logs)):
        alerts.append("slow-api")
    if re.search(r'"status":\s*5\d\d|"failure":',logs):
        alerts.append("api-5xx")
    disk=shutil.disk_usage("/var/lib/docker")
    if disk.free/disk.total<.2:
        alerts.append("disk")
    if os.getloadavg()[0]>.9*(os.cpu_count() or 1):
        alerts.append("cpu-load")
    mem={l.split(":")[0]:int(l.split()[1]) for l in Path("/proc/meminfo").read_text().splitlines()}
    if mem["MemAvailable"]<mem["MemTotal"]*.1:
        alerts.append("memory")
    backup=Path("/var/lib/creator-backup/success")
    if not backup.exists() or time.time()-backup.stat().st_mtime>26*3600:
        alerts.append("backup")
    return alerts

if __name__=="__main__":
    try:
        alerts=check()
    except Exception as exc:
        alerts=["monitor-or-service-unreachable",type(exc).__name__]
    print("creator",*alerts if alerts else ["healthy"])
    raise SystemExit(int(bool(alerts)))
