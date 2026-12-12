"""Shared CSV integrity checks for the additive label-fix workflow."""

import csv
import hashlib
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATASET = ROOT / 'data/commmnet_24k.csv'
SPLITS = ROOT / 'data/commmnet_24k_split.csv'
LABELS = ('Negative', 'Neutral', 'Positive')
RESULTS = ROOT / 'results/label_fix'
LABEL_DIR = ROOT / 'annotation/labels'
REVIEW = ROOT / 'annotation/review'
AGREEMENT = ROOT / 'annotation/agreement'
REVIEW_COLUMNS = ['comment_id', 'split', 'comment', 'label_option_1', 'label_option_2', 'final_label']


def read_csv(path, columns=None):
    with Path(path).open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames is None or (columns is not None and reader.fieldnames != columns):
            raise ValueError(f'{path}: expected columns {columns}')
        rows = list(reader)
    if any(None in row or None in row.values() for row in rows):
        raise ValueError(f'{path}: malformed CSV row')
    if rows and 'comment_id' in rows[0]:
        ids = [r['comment_id'] for r in rows]
        if not all(ids) or len(set(ids)) != len(ids):
            raise ValueError(f'{path}: blank or duplicate comment IDs')
    return rows


def write_csv(path, columns, rows):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('x', encoding='utf-8-sig', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def require_new(paths):
    for path in paths:
        if Path(path).exists():
            raise FileExistsError(f'Existing work will not be overwritten: {path}')


def load_dataset(dataset=DATASET, splits=SPLITS):
    rows = read_csv(dataset, ['comment_id', 'comment', 'sentiment'])
    assignments = read_csv(splits, ['comment_id', 'split', 'previously_retained'])
    mapping = {r['comment_id']: r['split'] for r in assignments}
    if {r['comment_id'] for r in rows} != mapping.keys():
        raise ValueError('Dataset and split IDs must match exactly')
    if any(r['sentiment'] not in LABELS for r in rows):
        raise ValueError('Dataset contains an invalid sentiment label')
    if set(mapping.values()) - {'train', 'validation', 'test'}:
        raise ValueError('Split must be train, validation or test')
    return [dict(r, split=mapping[r['comment_id']]) for r in rows]


def yt_rows(rows):
    return [r for r in rows if r['comment_id'].startswith('yt_')]


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False,
                                     sort_keys=True).encode('utf-8')).hexdigest()


def validate_labels(rows, expected_ids, column):
    ids = [r['comment_id'] for r in rows]
    if len(ids) != len(set(ids)) or set(ids) != set(expected_ids):
        raise ValueError('Labels must contain the same IDs, each exactly once')
    if any(r[column] not in LABELS for r in rows):
        raise ValueError(f'{column}: every label must be Negative, Neutral or Positive; '
                         'human labels must be filled in by humans')


def disagreements(rows, labels):
    eligible = {r['comment_id']: r for r in yt_rows(rows)}
    ids = [r['comment_id'] for r in labels]
    validate_labels(labels, ids, 'llm_label')
    if set(ids) - eligible.keys():
        raise ValueError('LLM labels contain unknown or external comment IDs')
    holdouts = {cid for cid, r in eligible.items() if r['split'] in {'validation', 'test'}}
    if not holdouts.issubset(ids):
        raise ValueError('LLM labels must cover ALL yt_ validation and test comments')
    suggestions = {r['comment_id']: r['llm_label'] for r in labels}
    return [dict(r, llm_label=suggestions[cid]) for cid, r in eligible.items()
            if cid in suggestions and r['sentiment'] != suggestions[cid]]


def sample_rows(rows):
    test = [r for r in yt_rows(rows) if r['split'] == 'test']
    if len(test) < 200:
        raise ValueError('Need at least 200 yt_ test comments')
    return random.Random(42).sample(test, 200)
