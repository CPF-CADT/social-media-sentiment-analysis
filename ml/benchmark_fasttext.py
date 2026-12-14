"""Run from the isolated inference environment with a reviewed package."""
import json
import os
import time
import threading
import psutil
import numpy as np
from inference_service.predictor import load


def main():
    if not os.getenv("MODEL_VERSION", "").startswith("provisional-fasttext-"):
        raise ValueError("Expected a private FastText version")
    process = psutil.Process()
    stop = threading.Event()
    peak = [process.memory_info().rss]

    def monitor():
        while not stop.wait(.01):
            peak[0] = max(peak[0], process.memory_info().rss)

    thread = threading.Thread(target=monitor, daemon=True)
    thread.start()
    cpu_start = time.process_time()
    wall_start = time.perf_counter()
    start = time.perf_counter()
    adapter, info = load()
    try:
        result = dict(version=info["version"], load_warmup_s=time.perf_counter()-start)
        texts = ["I really enjoyed this video.", "I wish the sound were better.", "This is a video about music."]
        single = [adapter.predict_one(t) for t in texts]
        batch = adapter.predict_detailed(texts)
        for a,b in zip(single,batch,strict=True):
            if a["status"]!="scored" or a["label"]!=b["label"]:
                raise ValueError("Prediction mismatch or missing prediction")
            for key,p in a["probabilities"].items():
                np.testing.assert_allclose(p,b["probabilities"][key],atol=1e-7)
        for size in (1,32,256):
            sample = (texts*size)[:size]
            times = []
            for _ in range(20):
                start = time.perf_counter()
                adapter.predict_detailed(sample)
                times.append(time.perf_counter()-start)
            result[size] = dict(p50_ms=1000*np.median(times),p95_ms=1000*np.percentile(times,95),
                                texts_per_second=size/np.mean(times))
        result["sampled_peak_rss_bytes"] = peak[0]
        result["peak_working_set_bytes"] = getattr(process.memory_info(), "peak_wset", None)
        result["cpu_percent_one_core"] = 100*(time.process_time()-cpu_start)/(time.perf_counter()-wall_start)
        print(json.dumps(result))
    finally:
        stop.set()
        thread.join()
        adapter.close()


if __name__=="__main__":
    main()
