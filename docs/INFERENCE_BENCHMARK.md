# Resident inference benchmark

## Private FastText SVM, 14 December 2026

Version provisional-fasttext-repro-20261214-01 ran on Windows x64 with Python 3.12.16, Gensim 4.4.0, scikit-learn 1.10.0 and one OpenBLAS and OpenMP thread. Run `python -m ml.benchmark_fasttext` with the private settings in the [integration guide](MODEL_INTEGRATION_GUIDE.md). Each batch size used 20 calls on repeated short authored English inputs. Timings include language detection, vectorization and prediction in process. Network, RQ and SQL are excluded.

| Batch | Median ms | p95 ms | Texts/s |
|---:|---:|---:|---:|
| 1 | 7.77 | 9.00 | 131.04 |
| 32 | 145.51 | 175.73 | 219.93 |
| 256 | 993.23 | 1276.63 | 249.98 |

Package verification, loading and warmup took 17.66 seconds after module startup. Process CPU averaged 91.56% of one logical core over loading and benchmarking. Windows peak working set reached 1,906,761,728 bytes (1.78 GiB). The 10 ms sampler observed 1,810,014,208 bytes. The private service started concurrently, so repeat on the intended host before sizing. Single and batch scores agreed within tolerance.

### Reproduced research split

The original notebook settings produced accuracy 0.88031723 and macro-F1 0.88038723. These results do not establish independent production accuracy. The matrix columns below are predictions and the rows are reference labels.

| Reference | Negative | Neutral | Positive | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| Negative | 1282 | 63 | 46 | .8496 | .9216 | .8841 |
| Neutral | 158 | 1182 | 75 | .8874 | .8353 | .8606 |
| Positive | 69 | 87 | 1199 | .9083 | .8849 | .8964 |

The exporter compared all 4,161 original in-memory test vectors, labels and winning confidences to the reproduced run. The service checked the packaged golden probabilities at startup. Full precision metrics, split hashes and support counts are in the local evaluation.json.

## Component-only diagnostic

On Windows x64 with Python 3.12.16, PyTorch 2.13.0+cpu, Transformers 5.27.1, OMP_NUM_THREADS=2 and the pinned offline CardiffNLP snapshot, `python -m ml.check_component` measured 1.246 s for tokenizer and model loading, 273 ms for the first single input and 101 ms for the following two-input batch in one run. Imports and SHA-256 checks were outside the timer. Single and batch results agreed within tolerance. These are one-shot diagnostics on short authored English sentences. No percentile, throughput or deployed ensemble inference claim follows from them.

## Full service

A repeat component run with all five upstream digests pinned gave the same probability vectors. Load took 637 ms, the first request 291 ms and the pair 177 ms. The two timings show why short component probes should not be used for service sizing.

No measured throughput or latency is available for a verified ensemble. Report no performance claim until the offline warmup and authenticated requests succeed. Synthetic fixture timing is excluded.

Run `python -m ml.benchmark authorized.csv 20` from the API environment with INTERNAL_TOKEN, INFERENCE_URL and isolated REDIS_URL. Supply at least 256 representative authorized rows with a text column. The benchmark uses one untimed warmup per batch size, then sequential requests of 1, 32 and 256 rows with prediction caching disabled. It reports batch median and nearest-rank p95 in milliseconds, scored rows per second and coverage. An inference error, version change, empty scored set or partial response invalidates the run.

Record the host CPU, RAM, thread settings, runtime lock, manifest digest, corpus digest, input length distribution, cold startup, peak RSS and the JSON results. Repeat with concurrent worker load before sizing queues. The default HTTP read timeout is 120 seconds for scoring and the queue job timeout is 290 seconds. A timeout is a failed run.
