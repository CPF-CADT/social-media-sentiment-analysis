# Frozen model verification

## Release review, 14 December 2026

No trusted package or independent gold evidence was available. The team's 88% is a reported figure only. No accuracy, recall, throughput or latency was measured for the intended artifact. Native health returned artifact_missing, model_loaded=false, model_version=null and analysis_ready=false. Prediction requests failed closed. No substitute scores were issued.

Package and adapter tests cover contract behavior with controlled inputs. Follow the [ML delivery and activation guide](MODEL_INTEGRATION_GUIDE.md) and attach the approved manifest digest, evidence digest, evaluation record, gate decision and real CSV results before revising this conclusion.

## Historical notes

The current review supersedes earlier counts, environment observations and procedures.

**Decision — do not promote.** The leading documented candidate is utils/sentiment_predictor.py with word and character TF-IDF, two frozen classification models, three frozen embedding models and sklearn heads. There is no comparable independently verified ranking. No fine-tuning or LLM substitution was performed.

The experiment branch final_test.py expects a validation score of 0.8151 and separate commmnet_24k.csv and split files. Validation is not an independent test. The ignored sentiment_model.metrics.json reports 15,531 training and 4,801 test examples, accuracy 0.7346 and macro-F1 0.6972. At confidence 0.84 it reports 0.8602 accuracy over only 0.5915 of inputs. No independently reproduced results, gold labels, weighted F1, class precision or recall, confusion matrix, calibration, confidence interval or full prediction coverage are available. The adjacent joblib lacks trusted provenance and was never deserialized.

Readable comments variants contain comment_id, comment and sentiment without video or split lineage. Windows denied reads of commmnet_24k_v2.csv and label_changes_v2.csv. No license or independent adjudication was inferred. No approved training CSV, validation set or 1,500-example unseen gold set was established.

### Historical split audit

Read-only inspection of label-fix via git show found 27,799 unique comment IDs with 20,597 train, 2,401 validation and 4,801 test assignments. The test labels comprise 2,184 neutral, 1,776 positive and 841 negative. NFKC normalization, case folding and whitespace collapse found zero matching comment strings across splits. These files lack video IDs, so unseen-video separation is unproven. Both agreement sheets have 200 rows and zero populated labels. The historical training split is larger than the 15,531 rows reported for the artifact. The files cannot establish its exact training membership or independent accuracy.

| Git blob contents | SHA-256 |
| --- | --- |
| data/commmnet_24k.csv | 2340b560af6c9a7dc7fc08d2b05a42f42f0f3d97a02762895a6a9445f001077d |
| data/commmnet_24k_split.csv | 792aa8b5523b88b5d964f18d0420e4e4254b4f6478cf11cf515607bf1fa7f92e |

## Reproduction and rollback

The pinned upstream weight file names and SHA-256 values for all five repositories are in ml/weights.json. Verify them independently when reviewing updates. Local provisioning downloaded the 501,045,531-byte Cardiff checkpoint. A subsequent upstream connection closed without a response, leaving the other four snapshots unverified. The offline diagnostic passed with the original research feature extractor. Its two short authored sentences produced normalized three-class distributions and consistent single/batch outputs. Transformers reported unused roberta.pooler.dense.weight and bias parameters. Review that warning before promotion. This component was never used as a fallback for the ensemble.

1. Use Python 3.12 in a separate inference environment. For Linux x86-64 install inference_service/runtime.lock. Review ml/revisions.json and ml/weights.json against upstream repositories. These are newly resolved pins, not proof of the historical revisions. Set HF_HUB_CACHE to a dedicated directory. Run `python -m ml.provision fetch ml/revisions.json` online during provisioning only. Retry using the same cache after interrupted downloads. Four models require safetensors. The pinned CardiffNLP revision uses the published pytorch_model.bin SHA-256 and weights-only loading.
2. Prepare reviewed train.csv with text, label, video_id, split=train and stable IDs. Record the source commit after review. Build config.json with version, git_commit and pretrained set to the contents of ml/revisions.json. Run `python -m ml.train train.csv config.json candidate` offline. Retain the exact environment freeze. Verify the manifest independently before supplying TRUSTED_MANIFEST_SHA256. Never bootstrap trust from an unreviewed downloaded joblib.
3. Stage model.joblib, manifest.json and the complete hub cache under models/registry with hub as the cache directory. Mount read-only. Keep the previous immutable bundle and trust digest. Recreate inference, verify authenticated readiness and register via backend.cli register-model. The registry starts a candidate. Verify single and batch results and model identity before evaluation.
4. Run `python -m ml.evaluate VERSION gold.csv train.csv validation.csv attestation.json` in the isolated API environment. Supply id, video_id, text, label, a, b and adjudicator for disputes. Attestation requires reviewer, frozen, independent_review, natural_mix and eval_set_sha256. Review evidence out of band. The tool checks IDs, normalized text, video overlap, annotation agreement and training digest. It reports coverage and rejects incomplete scoring. On success retain class order, confusion, Wilson 95% interval, macro and weighted F1, per-class metrics, ten-bin ECE and kappa. Human sign-off remains necessary.
5. Production overrides are disabled. Only activate an independently qualified registered version via the audited admin activation endpoint. For rollback drain in-flight scoring, restore the previous immutable bundle and trust digest, recreate inference, verify identity and reactivate that qualified version. Resume scoring after a smoke test. Historical runs retain their original version. A single resident version means cutover can cause temporary unavailability. No rollback drill has passed yet.
