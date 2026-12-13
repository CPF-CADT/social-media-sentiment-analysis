# Resident inference benchmark

## Component-only diagnostic

On Windows x64 with Python 3.12.16, PyTorch 2.13.0+cpu, Transformers 5.27.1, OMP_NUM_THREADS=2 and the pinned offline CardiffNLP snapshot, `python -m ml.check_component` measured 1.246 s for tokenizer and model loading, 273 ms for the first single input and 101 ms for the following two-input batch in one run. Imports and SHA-256 checks were outside the timer. Single and batch results agreed within tolerance. These are one-shot diagnostics on short authored English sentences. No percentile, throughput or deployed ensemble inference claim follows from them.

## Full service

A repeat component run with all five upstream digests pinned gave the same probability vectors. Load took 637 ms, the first request 291 ms and the pair 177 ms. The two timings show why short component probes should not be used for service sizing.

No measured throughput or latency is available for a verified ensemble. Report no performance claim until the offline warmup and authenticated requests succeed. Synthetic fixture timing is excluded.

Run `python -m ml.benchmark authorized.csv 20` from the API environment with INTERNAL_TOKEN, INFERENCE_URL and isolated REDIS_URL. Supply at least 256 representative authorized rows with a text column. The benchmark uses one untimed warmup per batch size, then sequential requests of 1, 32 and 256 rows with prediction caching disabled. It reports batch median and nearest-rank p95 in milliseconds, scored rows per second and coverage. An inference error, version change, empty scored set or partial response invalidates the run.

Record the host CPU, RAM, thread settings, runtime lock, manifest digest, corpus digest, input length distribution, cold startup, peak RSS and the JSON results. Repeat with concurrent worker load before sizing queues. The default HTTP read timeout is 120 seconds for scoring and the queue job timeout is 290 seconds. A timeout is a failed run.
