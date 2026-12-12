"""Build v2 from completed human reviews or a full set of Codex labels."""

import argparse
import os
import tempfile
from contextlib import ExitStack
from pathlib import Path

try:
    from .label_fix_common import (LABEL_DIR, LABELS, REVIEW, REVIEW_COLUMNS, ROOT, disagreements,
                                   load_dataset, read_csv, require_new, validate_labels, write_csv, yt_rows)
except ImportError:
    from label_fix_common import (LABEL_DIR, LABELS, REVIEW, REVIEW_COLUMNS, ROOT, disagreements,
                                  load_dataset, read_csv, require_new, validate_labels, write_csv, yt_rows)

V2 = ROOT / 'data/commmnet_24k_v2.csv'
CHANGES = ROOT / 'data/label_changes_v2.csv'
LLM_LABELS = LABEL_DIR / 'llm_labels.csv'
CONFIDENCE = LABEL_DIR / 'confidence.csv'
AUTO_ACCEPTED = LABEL_DIR / 'auto_accepted_train.csv'
AUTO_COLUMNS = ['comment_id', 'split', 'old_label', 'new_label', 'confidence', 'source']
CHANGE_COLUMNS = ['comment_id', 'split', 'old_label', 'new_label', 'source']


def read_codex_labels():
    return read_csv(LLM_LABELS, ['comment_id', 'llm_label'])


def read_policy_inputs():
    return (
        read_codex_labels(),
        read_csv(CONFIDENCE, ['comment_id', 'confidence']),
        read_csv(AUTO_ACCEPTED, AUTO_COLUMNS),
    )


def codex_decisions(rows, labels):
    try:
        validate_labels(labels, (r['comment_id'] for r in yt_rows(rows)), 'llm_label')
    except ValueError as error:
        raise ValueError(f'Codex-only mode requires one valid label for every yt_ row: {error}') from error
    return {r['comment_id']: (r['llm_label'], 'codex') for r in labels}


def review_queue(rows, labels, confidence, auto_accepted):
    expected = {r['comment_id']: r for r in disagreements(rows, labels)}
    if confidence is None:
        if auto_accepted:
            raise ValueError('Confidence is required to validate auto-accepted training changes')
        return expected, {}

    suggestions = {r['comment_id']: r['llm_label'] for r in labels}
    levels = {r['comment_id']: r['confidence'] for r in confidence}
    if len(levels) != len(confidence) or levels.keys() != suggestions.keys():
        raise ValueError('Confidence must cover every Codex label ID exactly once')
    if set(levels.values()) - {'high', 'medium', 'low'}:
        raise ValueError('Confidence must be high, medium or low')

    automatic = {}
    for cid, row in list(expected.items()):
        if row['split'] == 'train' and levels[cid] == 'high':
            automatic[cid] = dict(comment_id=cid, split='train', old_label=row['sentiment'],
                                  new_label=row['llm_label'], confidence='high', source='codex_high_conf')
            del expected[cid]
    accepted = {r['comment_id']: r for r in auto_accepted}
    if len(accepted) != len(auto_accepted) or accepted.keys() != automatic.keys():
        raise ValueError('Auto-accepted rows must cover exactly the changed high-confidence training IDs')
    for cid, row in automatic.items():
        if accepted[cid] != row:
            raise ValueError(f'{cid}: auto-accepted row does not match the original and Codex labels')

    for row in rows:
        cid = row['comment_id']
        if row['split'] in {'validation', 'test'} and levels.get(cid) == 'low':
            expected[cid] = dict(row, llm_label=suggestions[cid])
    return expected, {cid: (r['new_label'], r['source']) for cid, r in accepted.items()}


def review_decisions(rows, labels, review=REVIEW, *, confidence=None, auto_accepted=(),
                     allow_blank=False):
    """Validate review coverage and return (label, source) decisions by ID."""
    expected, automatic = review_queue(rows, labels, confidence, auto_accepted)
    decisions = {}
    for number in range(1, 4):
        path = review / f'review_{number}.csv'
        sheet = read_csv(path, REVIEW_COLUMNS)
        if allow_blank:
            print(f'{path.name}: {sum(not r["final_label"].strip() for r in sheet):,} blank final_label cells')
        for r in sheet:
            cid = r['comment_id']
            if cid in decisions:
                raise ValueError(f'Duplicate review ID across files: {cid}')
            if cid not in expected:
                raise ValueError(f'Unexpected review ID: {cid}')
            original = expected[cid]
            if (r['comment'] != original['comment'] or r['split'] != original['split']
                    or {r['label_option_1'], r['label_option_2']} != {original['sentiment'], original['llm_label']}):
                raise ValueError(f'Review content/options changed for {cid}')
            final_label = r['final_label']
            if final_label not in LABELS and not (allow_blank and not final_label.strip()):
                raise ValueError(f'{path.name}, {cid}: blank or invalid final_label; a human must enter '
                                 'Negative, Neutral or Positive')
            decisions[cid] = (final_label, 'human')
    if decisions.keys() != expected.keys():
        raise ValueError(f'Review IDs must cover the required queue exactly once; '
                         f'{len(expected.keys() - decisions.keys()):,} missing reviews')
    return decisions | automatic


def build_v2(rows, labels, review=REVIEW, output=V2, changes=CHANGES, *,
             confidence=None, auto_accepted=(), codex_only=False):
    require_new([output, changes])
    if output.resolve() == changes.resolve():
        raise ValueError('Dataset and ledger must have different paths')
    if codex_only:
        decisions = codex_decisions(rows, labels)
    else:
        decisions = review_decisions(rows, labels, review, confidence=confidence,
                                     auto_accepted=auto_accepted)
    result, ledger = [], []
    for r in rows:
        new_label, source = decisions.get(r['comment_id'], (r['sentiment'], None))
        result.append(dict(comment_id=r['comment_id'], comment=r['comment'], sentiment=new_label))
        if new_label != r['sentiment']:
            ledger.append(dict(comment_id=r['comment_id'], split=r['split'],
                               old_label=r['sentiment'], new_label=new_label, source=source))
    # Stage both files after all validation, then publish without replacing originals.
    with ExitStack() as stack:
        staged = []
        for path, columns, records in [
                (output, ['comment_id', 'comment', 'sentiment'], result),
                (changes, CHANGE_COLUMNS, ledger)]:
            path.parent.mkdir(parents=True, exist_ok=True)
            directory = stack.enter_context(tempfile.TemporaryDirectory(dir=path.parent))
            temporary = Path(directory) / path.name
            write_csv(temporary, columns, records)
            staged.append((temporary, path))
        for temporary, path in staged:
            os.link(temporary, path)
    print(f'Saved {len(result):,} rows, {len(ledger):,} label changes to {output}; ledger: {changes}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--dry-run', action='store_true',
                      help='Validate review coverage and count blank final labels without writing files')
    mode.add_argument('--codex-only', action='store_true',
                      help='Use Codex labels for every YouTube row and skip human review')
    args = parser.parse_args()
    try:
        rows = load_dataset()
        if args.codex_only:
            build_v2(rows, read_codex_labels(), codex_only=True)
            return
        labels, confidence, auto_accepted = read_policy_inputs()
        if args.dry_run:
            review_decisions(rows, labels, confidence=confidence, auto_accepted=auto_accepted,
                             allow_blank=True)
        else:
            build_v2(rows, labels, confidence=confidence, auto_accepted=auto_accepted)
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
