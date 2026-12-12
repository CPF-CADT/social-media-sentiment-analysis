"""Compare label versions and agreement-only training with the scratch ensemble."""

import argparse
import hashlib
import logging
import platform
import sys
from collections import Counter
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace

import numpy as np

try:
    from .build_v2_dataset import (AUTO_ACCEPTED, CHANGES, CHANGE_COLUMNS, CONFIDENCE, LLM_LABELS,
                                   V2, codex_decisions, read_codex_labels, read_policy_inputs,
                                   review_decisions)
    from .label_fix_common import (DATASET, LABELS, RESULTS, REVIEW, ROOT, SPLITS,
                                   load_dataset, read_csv, require_new)
except ImportError:
    from build_v2_dataset import (AUTO_ACCEPTED, CHANGES, CHANGE_COLUMNS, CONFIDENCE, LLM_LABELS,
                                  V2, codex_decisions, read_codex_labels, read_policy_inputs,
                                  review_decisions)
    from label_fix_common import (DATASET, LABELS, RESULTS, REVIEW, ROOT, SPLITS,
                                  load_dataset, read_csv, require_new)

sys.path.insert(0, str(ROOT))
import scratch_sentiment as scratch

LOG = logging.getLogger(__name__)


def validate_v2_rows(original, revised, ledger, decisions):
    if len(original) != len(revised):
        raise ValueError('v2 must preserve every original row and its order')
    changes = []
    for old, new in zip(original, revised):
        if any(old[key] != new[key] for key in ('comment_id', 'comment')):
            raise ValueError('v2 IDs, comment text and order must match the original')
        if new['sentiment'] not in LABELS:
            raise ValueError('Invalid v2 label')
        expected, source = decisions.get(old['comment_id'], (old['sentiment'], None))
        if (not old['comment_id'].startswith('yt_') and new['sentiment'] != old['sentiment']):
            raise ValueError('External labels must stay unchanged')
        if new['sentiment'] != expected:
            raise ValueError('v2 does not match the selected human-review or Codex-only decisions')
        if old['sentiment'] != new['sentiment']:
            changes.append(dict(comment_id=old['comment_id'], split=old['split'],
                                old_label=old['sentiment'], new_label=new['sentiment'], source=source))
    if ledger != changes:
        raise ValueError('v2 changes ledger does not match the original and revised datasets')
    return {r['comment_id']: r['sentiment'] for r in revised}


def confidence_cutoff(validation_y, validation_proba):
    """Use the baseline's validation grid, 87% target and 0.99 fallback unchanged."""
    validation_y = np.asarray(validation_y)
    if not len(validation_y):
        raise ValueError('Validation cohort is empty')
    for cutoff in np.arange(.50, .99, .005):
        keep = validation_proba.max(axis=1) >= cutoff
        if keep.any() and scratch.accuracy_score(validation_y[keep], validation_proba[keep].argmax(axis=1)) >= .87:
            return float(cutoff)
    return .99


def fit_ensemble(train, validation, test):
    if set(train.y) != {0, 1, 2}:
        raise ValueError('Training must contain all three sentiment classes')
    nb = scratch.NBSVM().fit(train.text, train.y.to_numpy())
    lr = scratch.TfidfLR().fit(train, train.y.to_numpy())

    def predict(frame):
        return .5 * nb.predict_proba(frame.text) + .5 * lr.predict_proba(frame)

    return predict(validation), predict(test)


def metrics(y, probabilities, cutoff):
    y = np.asarray(y)
    if not len(y):
        raise ValueError('Test cohort is empty')
    prediction = probabilities.argmax(axis=1)
    per_class = scratch.classification_report(y, prediction, labels=[0, 1, 2],
                                              target_names=list(LABELS), output_dict=True, zero_division=0)
    keep = probabilities.max(axis=1) >= cutoff
    return dict(accuracy=float(scratch.accuracy_score(y, prediction)),
                macro_f1=float(scratch.f1_score(y, prediction, labels=[0, 1, 2], average='macro', zero_division=0)),
                classes={label: per_class[label] for label in LABELS}, cutoff=cutoff,
                confident_accuracy=float(scratch.accuracy_score(y[keep], prediction[keep])) if keep.any() else None,
                coverage=float(keep.mean()), confident_count=int(keep.sum()), test_count=len(y))


def full_old_test(rows):
    """Apply the model's text cleaning to every original test row."""
    frame = scratch.pd.DataFrame(r for r in rows if r['split'] == 'test')
    frame['raw'] = frame['comment']
    frame['text'] = frame['raw'].map(scratch.clean)
    frame['y'] = frame['sentiment'].map({label: i for i, label in enumerate(LABELS)})
    return frame


def evaluate_combinations(parts, new_labels, fit_predict=None, *, agreement_test=None):
    fit_predict = fit_predict or fit_ensemble
    train, validation, test = parts
    if any(frame.empty for frame in parts):
        raise ValueError('Every fixed cohort must be nonempty')
    mapping = {label: i for i, label in enumerate(LABELS)}

    def updated(frame):
        return np.array([mapping[new_labels[cid]] for cid in frame.comment_id], dtype=int)

    validation_versions = [validation.y.to_numpy(), updated(validation)]
    test_versions = [test.y.to_numpy(), updated(test)]
    pending = []

    def queue_run(name, train_version, evaluation_version, validation_y, val_proba, test_y, test_proba):
        cutoff = confidence_cutoff(validation_y, val_proba)
        keep = val_proba.max(axis=1) >= cutoff
        met = bool(keep.any() and scratch.accuracy_score(
            validation_y[keep], val_proba[keep].argmax(axis=1)) >= .87)
        pending.append((name, train_version, evaluation_version, test_y, test_proba, cutoff, met))

    for train_version, names in [('old', ('A', 'B')), ('new', ('C', 'D'))]:
        frame = train.copy()
        if train_version == 'new':
            frame['y'] = updated(train)
        LOG.info('Fitting imported scratch ensemble with %s training labels (%d rows)', train_version, len(frame))
        val_proba, test_proba = fit_predict(frame, validation, test)
        for label_version, name in enumerate(names):
            queue_run(name, train_version, ('old', 'new')[label_version], validation_versions[label_version],
                      val_proba, test_versions[label_version], test_proba)
    if agreement_test is not None:
        agreed = train[train.comment_id.str.startswith('yt_') & (train.y.to_numpy() == updated(train))]
        LOG.info('Fitting imported scratch ensemble on %d training rows with matching old and Codex labels',
                 len(agreed))
        val_proba, test_proba = fit_predict(agreed, validation, agreement_test)
        queue_run('E', 'old = Codex', 'full old test', validation_versions[0], val_proba,
                  agreement_test.y.to_numpy(), test_proba)
    # Every cutoff above is locked using validation before any test score is computed.
    return [dict(name=name, train_version=train_version, evaluation_version=evaluation_version,
                 validation_target_met=met, **metrics(y, proba, cutoff))
            for name, train_version, evaluation_version, y, proba, cutoff, met in pending]


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_report(results, rows, new_labels, parts, output, inputs, *, codex_only=False):
    changed = Counter(r['split'] for r in rows if r['sentiment'] != new_labels[r['comment_id']])
    included = Counter(split for split, frame in zip(('train', 'validation', 'test'), parts)
                       for r in frame.itertuples() if LABELS[r.y] != new_labels[r.comment_id])
    lines = ['# Label version comparison', '',
             ('All v2 YouTube labels come from Codex without human review. External labels are unchanged.'
              if codex_only else 'V2 uses human decisions and auto-accepted high-confidence Codex training changes.'), '',
             'Same imported `scratch_sentiment.NBSVM()` and `TfidfLR()` defaults; ensemble weights 0.5/0.5.',
             'Default VADER lexicon/style features remain enabled. No pretrained classifier is used.', '',
             'Accuracy and per-class P/R/F1 are percentages; macro-F1 is on a 0–1 scale.', '',
             '| Run | Train → evaluation labels | Test accuracy | Macro-F1 | Negative P/R/F1 | Neutral P/R/F1 | Positive P/R/F1 | Cutoff | Confident accuracy | Coverage | Confident / total |',
             '|---|---|---:|---:|---|---|---|---:|---:|---:|---:|']
    for r in results:
        classes = [' / '.join(f"{r['classes'][label][metric]:.2%}" for metric in ('precision', 'recall', 'f1-score'))
                   for label in LABELS]
        confident = 'n/a' if r['confident_accuracy'] is None else f"{r['confident_accuracy']:.2%}"
        lines.append(f"| {r['name']} | {r['train_version']} → {r['evaluation_version']} | {r['accuracy']:.2%} | "
                     f"{r['macro_f1']:.4f} | {' | '.join(classes)} | {r['cutoff']:.3f} | {confident} | "
                     f"{r['coverage']:.2%} | {r['confident_count']:,} / {r['test_count']:,} |")
    lines += ['', 'Labels changed in the full dataset: ' + ', '.join(
        f'{s}={changed[s]:,}' for s in ('train', 'validation', 'test')) + '.', '',
        'Changed labels inside the fixed model cohort: ' + ', '.join(
        f'{s}={included[s]:,}' for s in ('train', 'validation', 'test')) + '.', '',
        'Baseline cohort sizes: ' + ', '.join(f'{s}={len(f):,}' for s, f in zip(('train', 'validation', 'test'), parts)) + '.', '',
        'The original imported load() cleans comments, removes conflicting cleaned-text labels across all splits, '
        'then removes duplicate cleaned texts. Its old-label cohort is fixed for A–D; no row moves split. '
        'Labels are replaced on those IDs without rerunning label-dependent filtering on v2. '
        'This preserves baseline A and isolates label changes; comments excluded by the original loader stay excluded. '
        'The original cross-split conflict filter is a limitation of the supplied baseline, not a new selection step.', '',
        'A/C use old validation labels; B/D use v2 validation labels. Each uses the original 0.500–0.985 '
        'cutoff grid (step 0.005), target 87%, fallback 0.990. Cutoffs are fixed before test scoring.']
    if codex_only:
        agreement_train_count = sum(r.comment_id.startswith('yt_') and LABELS[r.y] == new_labels[r.comment_id]
                                    for r in parts[0].itertuples())
        lines += ['', f'E trains on {agreement_train_count:,} YouTube training rows where the original and '
                  'Codex labels agree. It uses the old validation labels for its cutoff and scores every row '
                  'in the original test split with its old label.']
    unmet = [r['name'] for r in results if not r['validation_target_met']]
    if unmet:
        lines += ['', 'The validation target was not reached at the selected/fallback cutoff for: '
                  + ', '.join(unmet) + '. Confident-mode accuracy is n/a when test coverage is zero.']
    by_name = {r['name']: r for r in results}
    lines += ['', f"B − A: {(by_name['B']['accuracy'] - by_name['A']['accuracy']) * 100:+.2f} accuracy points. "
              'This is the effect of switching to v2 test labels for the model trained on old labels.', '',
              f"D − B: {(by_name['D']['accuracy'] - by_name['B']['accuracy']) * 100:+.2f} accuracy points. "
              'This is the effect of switching to v2 training labels when both models are scored against v2 test labels.', '',
              f"Supplied reference baseline: 73.5% accuracy / 0.697 macro-F1; local A: {by_name['A']['accuracy']:.2%} / "
              f"{by_name['A']['macro_f1']:.4f}. Any discrepancy is reported without changing settings or tuning on test scores.", '',
              'Input SHA-256 hashes:', '']
    lines += [f'- `{path}`: `{digest}`' for path, digest in inputs.items()]
    lines += ['', 'Environment: Python ' + platform.python_version() + '; ' + ', '.join(
        f'{name} {version(name)}' for name in ('numpy', 'pandas', 'scipy', 'scikit-learn', 'regex', 'contractions', 'vaderSentiment')) + '.', '']
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open('x', encoding='utf-8') as stream:
        stream.write('\n'.join(lines))
    print(f'Saved {output}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=RESULTS / 'comparison.md')
    parser.add_argument('--codex-only', action='store_true',
                        help='Verify v2 against every Codex YouTube label and skip human review inputs')
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
    try:
        require_new([args.output])
        if not V2.exists():
            raise ValueError('Missing data/commmnet_24k_v2.csv. Run annotation/scripts/build_v2_dataset.py first.')
        input_paths = [ROOT / 'scratch_sentiment.py', DATASET, SPLITS, V2, CHANGES, LLM_LABELS]
        if not args.codex_only:
            input_paths.extend([CONFIDENCE, AUTO_ACCEPTED, *[REVIEW / f'review_{i}.csv' for i in range(1, 4)]])
        inputs = {str(p.relative_to(ROOT)): sha256(p) for p in input_paths}
        rows = load_dataset()
        if args.codex_only:
            decisions = codex_decisions(rows, read_codex_labels())
        else:
            labels, confidence, auto_accepted = read_policy_inputs()
            decisions = review_decisions(rows, labels, confidence=confidence, auto_accepted=auto_accepted)
        new_labels = validate_v2_rows(rows, read_csv(V2, ['comment_id', 'comment', 'sentiment']),
                                     read_csv(CHANGES, CHANGE_COLUMNS), decisions)
        parts = scratch.load(SimpleNamespace(data=str(DATASET), split=str(SPLITS), keep_external=False))
        result = evaluate_combinations(parts, new_labels,
                                       agreement_test=full_old_test(rows) if args.codex_only else None)
        if inputs != {str(p.relative_to(ROOT)): sha256(p) for p in input_paths}:
            raise ValueError('Model/data/split inputs changed during evaluation; no report written')
        write_report(result, rows, new_labels, parts, args.output, inputs, codex_only=args.codex_only)
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
