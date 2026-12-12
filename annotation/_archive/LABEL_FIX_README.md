# Label-fix handoff

Work is on `label-fix`. Nothing has been staged, committed or pushed.
The supplied `scratch_sentiment.py` is present in the root and remains byte-for-byte
unchanged. All requested scripts now exist.

## Status

| Task | Files | Execution status |
|---|---|---|
| 1 | `LABELING_GUIDELINES.md` | DRAFT, 30 verbatim training-only examples; team review pending |
| 2 | `make_agreement_sample.py`, `agreement_report.py` | A/B sheets generated; 200 test comments each, labels blank |
| 3 | `flag_train_labels.py` | Ran all five folds; 2,159 of 15,531 yt_ training rows flagged |
| 4 | `llm_relabel.py` | Implemented/tested; no environment key set, no real API calls |
| 5 | `make_review_sheets.py` | Implemented/tested; actual sheets await LLM labels |
| 6 | `build_v2_dataset.py` | Implemented/tested; actual v2 awaits all human decisions |
| 7 | `compare_label_versions.py` | Implemented/tested with imported models; actual comparison awaits reviewed v2 |

The tools share `label_fix_common.py`. Comparison and v2 construction also share
the same complete-human-review validation. Existing project files and dependency
files were not edited. The checkout already had unrelated modifications, including
line-ending differences; the review patch excludes them.

The original CSVs contain 27,799 rows, including 22,733 `yt_` rows: 15,531 train,
2,401 validation, 4,801 test. Use the original split CSV for both label versions;
no second split file is needed. No real model comparison scores have been produced.

## Python environment

The model dependencies were installed into `/tmp/label-fix-venv`, leaving the
existing Windows `.venv` untouched. For the current Linux session:

```bash
source /tmp/label-fix-venv/bin/activate
```

OOF was run with `OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2` to limit CPU use.
`results/label_fix/environment_v2.txt` records the package versions used. If making
a fresh environment, install the dependencies listed in scratch_sentiment.py:

```bash
python3 -m pip install scikit-learn pandas regex contractions vaderSentiment joblib 'groq>=0.20,<1'
```

The isolated environment currently contains the model dependencies; the labeling
client can be installed there when preparing the API step:

```bash
uv pip install --python /tmp/label-fix-venv/bin/python 'groq>=0.20,<1'
```

## Humans: agreement

Review the draft guidelines first. Give A only `agreement/annotator_A.csv` and the
guidelines; give B only their corresponding file and the guidelines. Each works
independently and enters exactly Negative, Neutral or Positive in every label cell.
The assistant cannot stand in for either human. In Excel, save as CSV UTF-8.
Do not give labelers old labels, classifier predictions, OOF probabilities, or the
agreement report while they are labeling.

After BOTH files are complete, from the repository root:

```bash
python3 annotation/agreement_report.py
```

This creates `results/label_fix/agreement_report.md` with three percent agreements,
kappas and confusion tables. Existing sample sheets are protected from overwrite.

## Coordinator: OOF screening is complete

`results/label_fix/flagged_train.csv` exists and contains 2,159 unique yt_ training
IDs. Every row has an OOF disagreement and original-label probability strictly
below 0.25. All IDs, splits, text, source labels, and probability sums were checked.
No validation/test comments were used for fitting or selecting suspicious labels.

The script imports scratch_sentiment.clean and scratch_sentiment.TfidfLR with
lexicon=False, keeping its existing word/character TF-IDF settings. Vocabulary,
IDF, normalization and LR are fitted independently inside each of five stratified
folds (seed 42). It screens every yt_ training row, including cleaned duplicates;
it does not call the baseline's cross-split conflict/deduplication loader.

The command already executed was:

```bash
OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 python3 annotation/flag_train_labels.py
```

Do not rerun over the existing file. For a deliberate new screening artifact, use
`--output` with a new path. The normal LLM run reads the existing default file.
Keep this coordinator artifact away from human labelers and out of LLM prompts.

## LLM suggestions and blinded review

The normal target is now ready: 2,159 flagged training rows + ALL 2,401 validation
and 4,801 test rows = 9,361 comments. No API key is set in the assistant environment.
After installing the existing Groq requirement, supply a key via environment only:

```bash
read -rsp 'Groq API key: ' GROQ_API_KEY
export GROQ_API_KEY
printf '\n'
python3 annotation/llm_relabel.py
```

The script uses the existing declared Groq client and its documented
[chat completion interface](https://console.groq.com/docs/quickstart).
The default labeling assistant is llama-3.3-70b-versatile; override with --model
or GROQ_MODEL before starting a run. It never serves as the evaluation classifier.
Only guidelines and comment IDs/text enter prompts; old labels and OOF values do
not. Responses must contain every requested ID once and only valid class names.

Rerun the identical command to resume saved batches after rate limits. Changed
comments, guidelines or settings need a separate --output-dir; never mix runs.
The downstream scripts use the default annotation/relabel/llm_labels.csv.
An explicit --all-train option exists, but is not needed for the normal workflow
and must not be switched on midway through a run.

Once labeling completes:

```bash
python3 annotation/make_review_sheets.py
```

Give humans only annotation/review/review_1.csv through review_3.csv and the
guidelines. Keep results/label_fix/review_key_v2.csv and the coordinator transition
counts separate. Options are randomized with seed 42. Humans fill every final_label,
including the third class if both options are wrong. Save as CSV UTF-8.
The number of required reviews is unknown until the LLM run completes; no estimate
is a measured review count. A blank cell is never treated as approval.

After ALL three review files are complete:

```bash
python3 annotation/build_v2_dataset.py
python3 annotation/compare_label_versions.py
```

The builder creates data/commmnet_24k_v2.csv and data/label_changes_v2.csv. It rejects
missing/duplicate disagreement IDs, edited comments/splits/options, and empty or
invalid decisions. IDs, order, text, external rows and unreviewed labels are kept.
The comparison revalidates human decisions and checks v2 against its changes ledger.
No real v2 or comparison report has been created yet. Outputs are not overwritten.

## Exact-model comparison and interpretation

Comparison imports load(), NBSVM() and TfidfLR() from the unchanged scratch source.
It uses the default 50/50 ensemble, default hyperparameters and default VADER/style
features. It fits once on old training labels and once on reviewed training labels.
A/C choose confidence cutoffs on old validation labels; B/D on reviewed validation
labels. The original grid (0.500 to 0.985, step 0.005), 87% target and 0.990 fallback
are retained. All cutoffs are selected before any test scores are computed.

The original load() removes conflicting cleaned-text labels across all splits and
then duplicate cleaned text. Running it separately on old/new labels could change
the evaluated IDs. Instead it runs once on the original data; that baseline cohort
is fixed for A/B/C/D, and only its labels are replaced. No IDs move split, and
originally excluded comments stay excluded. The original cross-split conflict
filter is an inherited baseline limitation. The report discloses cohort counts
and label-change counts both inside that cohort and across the full v2 dataset.

results/label_fix/comparison.md will contain one A/B/C/D table: test accuracy,
macro-F1, each class's precision/recall/F1, cutoffs, confident accuracy and coverage.
B minus A measures test-label correction; D minus B measures the training-label
effect under reviewed evaluation labels. Signed differences are reported honestly,
including regressions. The supplied 73.5% / 0.697 baseline is a reference; any local
mismatch is reported without selecting new settings from test scores.
Model/data/split/review hashes and package versions accompany the report.

## Verification and diff

```bash
python3 -m unittest discover -s tests -v
```

Use the activated model environment for all tests. All 38 tests pass, including
real small-data fits of the imported LR and ensemble, OOF isolation, class-column
alignment, strict probability threshold, validation-only cutoff routing, CSV
integrity, review gates, v2 conservation and report rendering. Fixtures live only
in temporary directories; they are not real human annotations. Deliberately
changing <0.25 to <=0.25 made the threshold test fail; the original code was restored.
The real comparison CLI was checked to reject absent human-reviewed v2 data.

DEFINE/PLAN used the user's specification and tasks/plan.md. BUILD, VERIFY and
REVIEW cover all scripts. Real labeling, adjudication and A/B/C/D execution await
the key and humans. SHIP awaits the user's diff review; do not commit or push.

Review results/label_fix/label-fix.patch before any commit. It includes the supplied
scratch source plus new code/docs/tests and blank agreement sheets. Generated OOF
probabilities, environment artifacts, API keys, unrelated changes, and .abide event
logs are excluded. Generated results and v2 CSVs remain covered by existing ignores.

## 2026-12-10: Groq GPT-OSS response validation fix

The labeling request now supplies max_completion_tokens=8000 and, for
openai/gpt-oss-120b, reasoning_effort=low. Only message.content is used; any
separate reasoning field is ignored. The prompt and guidelines are unchanged.
The parser retains strict JSON support and also accepts comment_id,sentiment CSV
after discarding text before its header. Missing/duplicate/extra IDs and invalid
labels still fail validation. Failed attempts log at most the first 500 raw content
characters; API exception details are not logged. Existing batch/resume files and
the manifest format are unchanged.

Verified with offline request/response fixtures, including 100 CSV labels, retries,
resume, bounded diagnostics and reasoning-field exclusion. No live API call was
made for this fix. Rerun your existing command:

```bash
python3 annotation/llm_relabel.py --model openai/gpt-oss-120b
```

## 2026-12-10: Groq free-tier safeguards

This update supersedes the earlier fixed 8000-token request budget. The default
completion budget is now 3000, configurable with --max-completion-tokens. The
default --pause is 5 seconds between newly successful API batches: cached batches
are skipped without waits, and there is no trailing pause after the final batch.
Changing pause, retries or the token budget preserves manifest identity and cached
labels. Model, batch size, prompt/guidelines, comment text and target IDs remain
protected by the manifest. The prompt and guidelines themselves did not change.

Both {"labels": [...]} and a bare [...] JSON array use identical strict row, ID
and class validation. Existing CSV/preamble support remains available. Only
message.content is used; GPT-OSS-120B still requests reasoning_effort=low.

429 errors honor Retry-After (seconds or HTTP date); missing/invalid values fall
back to 60 seconds. The script logs “rate limited, waiting Ns”, sleeps and retries
without consuming a --retries attempt. Daily token/request exhaustion stops with
“Daily limit reached, rerun the same command later to resume”. A 413 stops after
one request and asks you to lower --batch-size. Since batch size is part of run
identity, a smaller size requires a new --output-dir; existing batches stay intact.
Neither terminal path prints a traceback or retries the same rejected request.

Startup prints the batch count, rough input-token range per request (UTF-8 bytes
divided by four plus message overhead), completion budget and rough total. These
are estimates, not tokenizer counts or a guarantee of remaining account quota.
The current manifest uses model openai/gpt-oss-120b and batch size 100. Resume it:

```bash
python3 annotation/llm_relabel.py --model openai/gpt-oss-120b --batch-size 100 --max-completion-tokens 3000 --pause 5
```

38 offline tests pass, including real CLI dispatch with a fake SDK, strict JSON
shapes, unlimited temporary-429 waits versus bounded validation retries, daily
limits, 413, header handling, saved-batch resume, pacing and manifest identity.
No live API calls were made while testing this update.
