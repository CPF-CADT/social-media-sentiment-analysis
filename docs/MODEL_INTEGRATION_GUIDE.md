# Supplying and activating a model

## Private FastText exception for staging

The original vectors and SVM were missing. Authorized reproduction used the trusted notebook and comments_fasttext.csv together. Reuse the existing private package at models/registry/provisional-fasttext-repro-20261214-01. Pin SHA-256 21de3031897d4487d7bfdc785eddf10af03e3f28b9f999b91fe6168e31c5c0c4. A second hashing pass with PowerShell Get-FileHash checked every payload plus the source classifier, notebook and dataset. This is local integrity evidence. Independent qualification is still required.

Only for an authorized future reproduction in a clean research checkout, install inference_service/fasttext.lock plus pandas==3.1.2 in Python 3.12.16. Set PYTHONHASHSEED=42, OPENBLAS_NUM_THREADS=1 and LOKY_MAX_CPU_COUNT=2. Run `python -m ml.reproduce_fasttext provisional-fasttext-repro-NEWREVISION` with a unique suffix. This executes the trusted notebook code, excluding logistic regression and display. It preserves the notebook's stratified 19,417/4,161/4,161 split, seed 42, 200-dimensional skip-gram, window 5, minimum count 1, 10 negatives, 20 epochs, one worker and calibrated LinearSVC(C=1), ensemble=False. Review evaluation.json and all hashes before pinning. No private artifacts belong in Git.

### Alternative export from a surviving original kernel

For an original export use a version without the reserved repro- suffix. The notebook alone does not serialize ft.wv.

In the original trusted kernel with ft, test, X_test and the notebook functions still present, restore models/fasttext_svm/fasttext_svm.joblib and fasttext_svm_test_predictions.csv under PROJECT_ROOT. Run this cell once per new revision.

```python
import sys
sys.path.insert(0, str(PROJECT_ROOT))
from ml.export_fasttext import export
export(globals(), "provisional-fasttext-01")
```

The exporter compares original features and saved predictions before writing models/registry/provisional-fasttext-01. It retains Gensim subword vectors including unseen-word behavior. Review provenance and recompute SHA-256 separately for every file and the manifest. Compare the source classifier hash against the copy. Only load trusted pickle files from a read-only directory after independent review. Never commit the package or CSV. A plain word list or .vec export loses subword behavior.

### Start either private package

Use a separate Python 3.12 environment with inference_service/fasttext.lock. Compare the package requirements.lock to the environment before startup. Library checks and warmup passed for the reproduced package. Substitute the actual pinned version for the example below.

Use dedicated empty PostgreSQL and Redis instances with unique credentials and loopback bindings. Set APP_ENV=test, APP_MODE=production, ALLOW_OVERRIDE=true, DEV_AUTO_USER=false, YOUTUBE_APPROVED=false, ORIGIN=http://127.0.0.1:3015, INFERENCE_URL=http://127.0.0.1:8015, MODEL_VERSION=provisional-fasttext-01, REGISTRY to the absolute registry path and TRUSTED_MANIFEST_SHA256 to the approved pin. Set DATABASE_URL and REDIS_URL with host 127.0.0.1. Use fresh INTERNAL_TOKEN and REPORT_SECRET. Keep all services on loopback with no public ingress. Never reuse these settings in production.

1. In the isolated inference environment run `python -m ml.benchmark_fasttext` and retain warmup, single/batch agreement, p50, p95, throughput and sampled peak RSS. Then run `python -m uvicorn inference_service.main:app --host 127.0.0.1 --port 8015`.
2. Use the regular API runtime and shared private settings for migrations, API, workers and reconciler. Run `python -m backend.cli register-model`. Check the candidate digest. Activate through the admin endpoint with an audited override_reason of at least 20 characters. Require model_state provisional, target_verified false and the private banner. Verify CSV, topics, comparison, feedback and downloads before demonstration.
3. To switch back, drain workers, stop private inference, remove the override and switch to the existing frozen-ensemble runtime with its own version and trusted pin. Follow the standard qualification below. No frontend or API rebuild is needed for this adapter selection. Live replacement remains untested.

## ML team delivery

The reported 88% is unverified. Supply a reviewed export and its evidence separately from the application. Never accept a joblib file through the web UI. Loading it can execute code. Verify origin and signatures before opening any export.

Use Python 3.12 with inference_service/runtime.lock. Start with the original model.joblib and manifest.json from the research export. Preserve version, git_commit, timezone-aware training_date, library_versions, pretrained repository revisions, snapshot_sha256, artifact_sha256, research_sha256 and training_dataset_sha256. Include a reviewed evaluation.json with reported_accuracy as a fraction or null, evaluation method and limitations. Keep row-level data out of this package.

From the repository root in Bash, set MODEL_VERSION to the exact export version. Use the example class order only if it matches the estimator's classes_.

```bash
export MODEL_VERSION=replace-with-export-version
export REGISTRY="$PWD/models/registry"
python -m ml.package_model /reviewed/source "$REGISTRY/$MODEL_VERSION" /reviewed/evaluation.json \
  --name "Creator ensemble" --provenance "approved dataset revision and owner" \
  --order negative neutral positive
```

The destination must be new. Check [the schema](../contracts/model-package.schema.json) and the SHA-256 entries for model.joblib, preprocessing.json, labels.json, requirements.lock and evaluation.json. Separately stage the complete approved hub/ cache under the version directory, preserving blobs and internal snapshot links. Match all five pinned revisions, tokenizer files and snapshot hashes to the export and ml/weights.json. The packager does not copy this cache. Keep serving offline.

An independent reviewer signs off on the manifest digest and provenance. Transfer the approved digest separately and compare it with sha256sum on receipt. With TRUSTED_MANIFEST_SHA256 exported from that approval, run the following.

```bash
python -m inference_service.package
```

This checks the package envelope and top-level files. Verify the snapshots and actual loading during startup. The supported architecture frozen-ensemble-v1 uses word and character TF-IDF, two frozen classification heads, three embedding models and a sklearn stack. The English research-clean-v1 pipeline returns creator.sentiment.v1 scores in the declared order. Respect 5,000 characters and 256 items per batch. Empty, unsupported and failed items must remain unlabelled. Any different architecture requires an explicitly reviewed loader, packaging changes and adapter tests. Never import executable paths supplied by a manifest.

## Operator qualification

Start the stack per [deployment guide](DEPLOYMENT_GUIDE.md). Drain active scoring before replacing the single resident model. Set MODEL_VERSION and TRUSTED_MANIFEST_SHA256 in the protected Compose environment and confirm the registry mount is read-only. Keep the version exported in the shell as well. Leave overrides disabled.

```bash
docker compose up -d --build --force-recreate --no-deps inference
docker compose logs --tail=100 inference
docker compose exec api python /srv/start.py app python -m backend.cli register-model
```

Confirm authenticated /v1/model metadata matches the digest and version after warmup. Registration records a candidate. A missing version selects legacy configuration, so always pin the intended package explicitly.

Mount independent evidence from a protected absolute EVIDENCE_DIR. Provide train.csv and validation.csv with id,video_id,text and the original training digest. Freeze at least 1,500 adjudicated natural-mix examples from unseen videos with id,video_id,text,label,a,b,adjudicator. Resolve disagreements and exclude overlapping identifiers and normalized texts. In attestation.json include reviewer, eval_set_sha256 of the exact gold.csv bytes and true values for frozen, natural_mix and independent_review.

```bash
docker compose run --rm --no-deps -v "$EVIDENCE_DIR:/evidence:ro" api \
  python -m ml.evaluate "$MODEL_VERSION" /evidence/gold.csv /evidence/train.csv \
  /evidence/validation.csv /evidence/attestation.json
```

Review coverage, inter-rater agreement, accuracy and interval, per-class recall against RECALL_FLOOR, macro F1, confusion matrix and calibration. Require the application gate including accuracy of at least 85% and independent approval. In Admin → Models activate the qualified ID (admin POST /api/v1/admin/models/{id}/activate with {}), inspect the audit event and confirm health reports the active version and analysis_ready. Investigate 409 MODEL_GATE_FAILED or 503 MODEL_UNAVAILABLE before retrying.

On an isolated test stack run [real CSV acceptance](../tests/real_csv_acceptance.py) with APP_ENV=test, APP_MODE=production, YOUTUBE_APPROVED=false, ACCEPTANCE_CSV, APPROVED_CSV_SHA256, ACCEPTANCE_VERSION and ACCEPTANCE_MAPPING JSON. Use the same test database, broker and service credentials as its workers. Verify a single prediction, batch parity, CSV persistence, comparison and both export types. Retry a previously failed import from History and verify a new run ID.

If qualification or smoke tests fail, stop new scoring, drain jobs, restore the prior image, package and trusted digest, recreate inference, verify identity and reactivate the prior qualified ID if needed. Check health and audit history before resuming. With no approved prior version, leave analysis unavailable.
