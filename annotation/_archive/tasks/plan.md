# Label quality workflow

Source specification: the user's seven-task label-fix request (2026-12-10).

Acceptance criteria: original data and split bytes remain unchanged; all labeling
inputs hide model predictions; test/validation are selected in full; only explicit
human decisions change labels; the original scratch model and settings are reused.
No commit or push before the user sees the diff.

1. Add draft guidelines with training-only examples; generate 200 blinded test
   comments for two humans. Verify IDs, blanks, seed, and report metrics.
2. Add train-only OOF screening using original model cleaning. Verify fold-local
   features, selection threshold and class/probability alignment.
3. Add resumable Groq labeling (client already declared in requirements.txt), strict
   response validation and provenance checks. Verify with offline client responses.
4. Create blinded disagreement sheets and a separate coordinator key. Verify exact
   coverage, random options, empty final labels, and protection of existing work.
5. Build v2 only after complete human review. Verify no missing/duplicate reviews,
   unchanged IDs/comments/order/external rows, and a complete changes ledger.
6. Import the exact scratch model for A/B/C/D; choose cutoffs using validation only.
   Verify metrics and unchanged model source. Do not tune using test results.
7. Review code and security, run tests and safe CLIs, show the diff and handoff.

Dependencies / gates:
- Agreement labeling and disagreement adjudication require humans; never fabricate.
- The supplied scratch_sentiment.py is now present and remains unchanged.
  OOF screening ran; real comparison awaits complete human-reviewed v2 data.
- LLM execution requires an environment API key; never load or save keys in files.
- Original CSVs have 27,799 rows (22,733 yt_) in this checkout; don't assume baseline
  data identity or promise the reported baseline score without reproduction.

## Resumed model-dependent slices

The original scratch_sentiment.py is now present in the root. Keep its bytes
unchanged. Use its clean(), TfidfLR and NBSVM rather than duplicate model code.

1. Test and build five-fold OOF screening on every yt_ training row. Fit all
   vocabulary/IDF/normalization inside each fold; align class probability columns.
   Use seed 42 and flag only disagreement AND original-label probability < 0.25.
   Run it and validate flagged_train.csv schema, IDs, split and probabilities.
2. Test and build A/B/C/D comparison on the original load() cohort, fixed before
   replacing labels. This avoids its label-dependent conflict filtering changing
   the evaluation population between versions. Use original model constructors,
   0.5 ensemble weights, default lexicon features and original validation cutoff
   grid/target/fallback. No model code or hyperparameters change.
3. Require human-reviewed v2 input, validate preserved IDs/text and change ledger;
   choose cutoffs on corresponding old/new validation labels before computing any
   test metrics. Generate the report only when real v2 exists.
4. Update handoff and diff, verify source hashes and tests. Do not commit or push.

## Groq GPT-OSS validation fix

Acceptance: keep make_messages() and guidelines unchanged; use only message.content;
set reasoning_effort=low for openai/gpt-oss-120b and max_completion_tokens=8000;
retain JSON responses and accept strict comment_id,sentiment CSV after any preamble;
log at most the first 500 raw content characters on each failed attempt. Preserve
ID/label validation, retries and existing resumable output files. Do not commit.

1. Add failing offline tests for SDK settings, reasoning exclusion, 100-row CSV,
   strict malformed-response rejection, bounded diagnostics and retry/resume.
2. Implement the narrow request/parser/logging fix; run focused and full tests.
3. Review the diff, verify protected hashes/prompt equality, update handoff/diff.

## Groq free-tier reliability fix

Source: user's five concrete requirements. Keep the entire prompt function and
labeling guidelines unchanged, preserve strict row/ID/class validation, and do not
commit or perform live labeling for verification.

1. Add offline failing cases for bare arrays and invalid rows; implement the same
   validation for both JSON shapes, retaining CSV support.
2. Add deterministic error fixtures for 429 Retry-After/default waits without
   consuming retries, daily token/request exhaustion, and terminal 413 errors.
   Keep completed batches intact and verify resume after terminal errors.
3. Add default completion budget 3000 and inter-success pause 5s, expose both CLI
   flags, print batch count and rough per-request input/completion token budget.
   Verify timing options/budgets/retries do not change manifest identity, while
   model/batch size/guidelines/input/prompt changes still refuse unsafe resume.
4. Run focused/full tests, review failure boundaries and hashes, update docs/diffs.
