# Label-fix workflow

| Path | Contents |
| --- | --- |
| `../data/` | Original dataset and split CSVs. The v2 builder will write the new dataset and change ledger here. |
| `LABELING_GUIDELINES.md` | Sentiment labeling and confidence guidelines. |
| `labels/input/` and `labels/output/` | 229 blind input chunks and their 229 labeled outputs. |
| `labels/` | Blind ID key, priority index, merged labels, confidence, progress log, auto-accepted training changes, and merge report. |
| `review/` | Three blinded review sheets and the coordinator’s unblinding key. |
| `agreement/` | Independent annotation sheets for annotators A and B. |
| `scripts/` | Chunk validator, agreement report, v2 builder, version comparison, and shared helpers. |
| `_archive/` | Prior pipeline scripts, experiments, and workflow records. |

## Codex-only v2

The current v2 dataset uses the Codex label for every YouTube row, with no human review. External rows retain their original labels. Every changed row in the v2 ledger has `source=codex`.

From the repository root, run `python annotation/scripts/build_v2_dataset.py --codex-only` to build the dataset and ledger, then run `python annotation/scripts/compare_label_versions.py --codex-only` to write the comparison to `results/label_fix/comparison.md`. The report includes the four old/Codex combinations and a run trained only on YouTube rows where the two labels agree.

## Human-review workflow

The default mode remains available for a separate human-reviewed build. Both modes use the same output paths and reject existing files.

1. Complete the human review sheets and have both annotators independently complete their agreement sheets. From the repository root, run `python annotation/scripts/build_v2_dataset.py --dry-run` to count blank review cells.
2. Run `python annotation/scripts/agreement_report.py`.
3. Run `python annotation/scripts/build_v2_dataset.py` to generate `data/commmnet_24k_v2.csv` and its change ledger. The ledger records human and high-confidence Codex sources.
4. Run `python annotation/scripts/compare_label_versions.py` to compare label versions.
