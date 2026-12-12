"""Flag suspicious training labels using five-fold, training-only OOF probabilities."""

import argparse
import json
import logging
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedKFold

from annotation.scripts.label_fix_common import LABELS, RESULTS, ROOT, load_dataset, require_new, write_csv

sys.path.insert(0, str(ROOT))
import scratch_sentiment as scratch

LOG = logging.getLogger(__name__)
COLUMNS = ['comment_id', 'comment', 'old_label', 'oof_probs']


def training_frame(rows):
    # Do not call scratch.load(): its cross-split conflict filtering would use holdouts.
    selected = [r for r in rows if r['split'] == 'train' and r['comment_id'].startswith('yt_')]
    if not selected:
        raise ValueError('No yt_ training comments')
    frame = pd.DataFrame(selected)
    frame['raw'] = frame.comment
    frame['text'] = frame.raw.map(scratch.clean)
    frame['y'] = frame.sentiment.map({label: i for i, label in enumerate(LABELS)})
    if frame.y.isna().any():
        raise ValueError('Invalid training labels')
    return frame


def oof_probabilities(frame, model_type=None):
    model_type = model_type or scratch.TfidfLR
    y = frame.y.to_numpy(dtype=int)
    if any(np.count_nonzero(y == k) < 5 for k in range(len(LABELS))):
        raise ValueError('Five-fold stratification requires at least five training rows per class')
    np.random.seed(42)
    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    probabilities = np.full((len(frame), len(LABELS)), np.nan)
    for number, (fit_ids, heldout_ids) in enumerate(folds.split(frame.text, y), 1):
        LOG.info('OOF fold %d/5: fit=%d held-out=%d', number, len(fit_ids), len(heldout_ids))
        # This imported class fits vocabulary, IDF and normalization only on fit_ids.
        model = model_type(lexicon=False).fit(frame.iloc[fit_ids], y[fit_ids])
        classes = np.asarray(model.model.classes_, dtype=int)
        if set(classes) != set(range(len(LABELS))):
            raise ValueError('Fold model must contain every sentiment class')
        probabilities[np.ix_(heldout_ids, classes)] = model.predict_proba(frame.iloc[heldout_ids])
    return probabilities


def select_flags(frame, probabilities):
    if (probabilities.shape != (len(frame), len(LABELS)) or not np.isfinite(probabilities).all()
            or (probabilities < 0).any() or (probabilities > 1).any()
            or not np.allclose(probabilities.sum(axis=1), 1)):
        raise ValueError('Expected finite, normalized three-class OOF probabilities')
    y = frame.y.to_numpy(dtype=int)
    given_probability = probabilities[np.arange(len(frame)), y]
    flagged = (probabilities.argmax(axis=1) != y) & (given_probability < .25)
    return [dict(comment_id=row.comment_id, comment=row.comment, old_label=row.sentiment,
                 oof_probs=json.dumps(dict(zip(LABELS, map(float, probs)))))
            for row, probs, keep in zip(frame.itertuples(index=False), probabilities, flagged) if keep]


def flag_training(rows, output=RESULTS / 'flagged_train.csv'):
    require_new([output])
    frame = training_frame(rows)
    flags = select_flags(frame, oof_probabilities(frame))
    write_csv(output, COLUMNS, flags)
    print(f'Flagged {len(flags):,} of {len(frame):,} yt_ training rows. Saved {output}', flush=True)
    print('Coordinator artifact only: do not show OOF probabilities to LLMs or human labelers.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=RESULTS / 'flagged_train.csv')
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
    try:
        flag_training(load_dataset(), args.output)
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
