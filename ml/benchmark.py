import time
import json
import math
import statistics
import sys
from .evaluate import read
from pathlib import Path
from backend.models_api import remote

if __name__=="__main__":
    rows=read(Path(sys.argv[1]))
    if len(rows)<256:
        raise ValueError("Supply at least 256 authorized benchmark texts")
    repeats=int(sys.argv[2]) if len(sys.argv)>2 else 20
    if repeats<2:
        raise ValueError("Need at least two timed batches")
    version=None
    for n in (1,32,256):
        timings=[]
        scored=0
        for index in range(repeats+1):
            texts=[rows[(index*n+j)%len(rows)]["text"] for j in range(n)]
            start=time.perf_counter()
            response=remote("/v1/predict",texts,cache=False)
            duration=time.perf_counter()-start
            version=version or response["model_version"]
            if response["model_version"]!=version or len(response["items"])!=n:
                raise RuntimeError("Model changed or incomplete batch")
            if any(item["status"]=="error" for item in response["items"]):
                raise RuntimeError("Prediction error")
            if index:
                timings.append(duration)
                scored+=sum(i["status"]=="scored" for i in response["items"])
        if not scored:
            raise RuntimeError("No scorable benchmark inputs")
        print(json.dumps(dict(version=version,batch=n,repeats=repeats,
            median_ms=1000*statistics.median(timings),
            p95_ms=1000*sorted(timings)[math.ceil(.95*repeats)-1],
            coverage=scored/(n*repeats),scored_per_second=scored/sum(timings))),flush=True)
