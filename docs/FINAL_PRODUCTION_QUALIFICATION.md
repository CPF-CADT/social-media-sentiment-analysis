# Production qualification · 14 December 2026

**BLOCKED — independent qualification.** The candidate is provisional-fasttext-repro-20261214-01. No frozen, adjudicated unseen-video bundle, paired train/validation corpus with video provenance, reviewer attestation or owner sign-off was supplied. The local research CSV contains comment_id, comment and sentiment only. No independent inference run or qualification decision was made. Never promote this test-only version.

| Check | Status | Local evidence under output/sprint |
|---|---|---|
| Package | PASS | parity.log and check.py. Manifest SHA-256 21de3031897d4487d7bfdc785eddf10af03e3f28b9f999b91fe6168e31c5c0c4. Loader rehashed the classifier, Gensim vectors, requirements, evaluation and golden cases against this pin |
| Compatibility | PASS | Every inference_service/fasttext.lock version matched. Gensim 200 dimensions, calibrated LinearSVC, Negative/Neutral/Positive class order and normalized probability sums checked |
| Parity | PASS | 4,161 research labels and winning confidences matched after tokenization, pooling and L2 normalization before language policy. Inference warmup and private service checks passed |
| Independent quality | BLOCKED | No admissible evidence for accuracy, macro/weighted F1, precision, recall, confusion, Wilson interval, calibration or reviewer agreement. The [research metrics](INFERENCE_BENCHMARK.md) are excluded |
| Regression | PASS | final-tests.log 47 passed, 63 subtests and one Starlette warning. unit.log 36 passed. Type checks, Ruff, schema mypy and generated contract comparison were clean |
| Responsive accessibility | PASS | responsive.log. Chrome, login and dashboard at 375, 768 and 1440 px, no horizontal overflow or serious/critical axe violations. Keyboard-only, screen reader and cross-engine review NOT RUN |

## Local performance

Two Python 3.12 processes ran ml.benchmark_fasttext, each with 20 calls per size, one OpenMP and BLAS thread. bench1.log and bench2.log include loading, integrity checks and warmup. The first run overlapped recovery work. The second reused the host cache. No OS cache flush was attempted. A truly cold machine and controlled multi-worker load sweep remain NOT RUN.

| Run | Load s | Batch | Median ms | p95 ms | Texts/s |
|---|---:|---:|---:|---:|---:|
| First |27.72|1|5.62|7.12|168.0|
| First |27.72|32|156.58|192.06|197.2|
| First |27.72|256|1347.51|1840.84|186.6|
| Repeat |18.41|1|5.62|7.11|171.3|
| Repeat |18.41|32|124.57|179.35|234.0|
| Repeat |18.41|256|1075.56|1439.22|228.9|

Peak Windows working sets were 1,905,889,280 and 1,906,831,360 bytes. CPU averaged 86.97% and 91.59% of one logical core. The first large batch rate was 18.5% lower. Concurrent work and cache state varied, so the difference cannot be attributed solely to workers. These are adapter timings. See [replacement](MODEL_REPLACEMENT_GUIDE.md) for independent evaluation.
