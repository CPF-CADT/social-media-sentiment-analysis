# Remaining labeling plan

1. Label every remaining chunk in order, from the next unlabeled chunk through
   `chunk_0229.csv`, following approved guidelines v2. Read and judge each comment
   individually. Use code only for file handling, validation, sampling, and reporting,
   never to derive a label. During labeling, do not open `key.csv`, the priority index,
   old labels, or anything in `results/`. Reread the guidelines before each block of
   ten chunks and validate each output immediately after writing it. Resume from the
   first chunk without a valid output.
2. After every 15 completed chunks, append the cumulative chunk counts, label
   distribution, percentage of low-confidence labels, and a spot-check of five Positive
   and five Negative medium-confidence comments to `progress_log.md`. Sample each
   label group using the checkpoint chunk number as the random seed and include the
   label ID, comment, and label for each sampled row.
3. Immediately after `chunk_0073.csv` validates, run Step 4. Randomly sample 200
   priority comments and relabel them blind, without consulting the first-pass labels.
   Compare the independent labels only after the second pass is complete. Record the
   result in `progress_log.md`. If agreement is at least 90%, continue automatically
   with `chunk_0074.csv`. If agreement is below 90%, stop and report which guideline
   decisions led to flips. The user reviewed this run's 87% result and authorized
   resuming at `chunk_0074.csv`.
4. After `chunk_0229.csv` validates, run Step 5 and Step 6. Before merging, move any
   partial Groq run from `annotation/relabel/` to `annotation/relabel_groq_partial/`.
   Use the key to write `annotation/relabel/llm_labels.csv` and
   `annotation/codex_label/confidence.csv`. Generate blinded review sheets with
   randomized label option order. Include every changed validation or test row,
   every low-confidence validation or test row even if its label did not change,
   and every changed training row with medium or low confidence. Auto-accept high-confidence
   training changes with source `codex_high_conf`. Use source `human` for final
   decisions made in human review. Report the old and new label distributions,
   changes per split, rows requiring human review, and auto-accepted training
   changes. Stop at that point. Do not run `compare_label_versions.py`.
5. Leave the approved guidelines as written. Log recurring ambiguities in
   `progress_log.md` and use low confidence when two labels are reasonable.

If a chunk output already exists and validates, skip it and continue;
only write STOP for agreement < 90% at Step 4, a validation failure you can't
fix, or when Step 6 is finished. Write the reason in `annotation/codex_label/STOP`.
Never write `STOP` for a normal pause.

When capacity runs out, stop after a complete, validated chunk. Record the latest
completed chunk and the next chunk in `progress_log.md` if the stop falls between
regular checkpoints.

Resume prompt: “Continue RUN_PLAN.md from where progress_log.md ends.”
