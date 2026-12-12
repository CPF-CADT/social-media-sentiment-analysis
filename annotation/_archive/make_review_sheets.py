"""Create blinded disagreement sheets; retain the old/new mapping for coordinators."""

import argparse
import random
from collections import Counter

from annotation.scripts.label_fix_common import (
    LABEL_DIR, RESULTS, REVIEW, REVIEW_COLUMNS, disagreements, load_dataset, read_csv,
    require_new, write_csv,
)

KEY_COLUMNS = ['comment_id', 'split', 'old_label', 'llm_label', 'label_option_1_source']


def make_sheets(rows, labels, output=REVIEW, key=RESULTS / 'review_key_v2.csv'):
    changed = disagreements(rows, labels)
    paths = [output / f'review_{i}.csv' for i in range(1, 4)]
    require_new([*paths, key])
    rng = random.Random(42)
    rng.shuffle(changed)
    sheets, mapping = [], []
    for r in changed:
        old_first = bool(rng.getrandbits(1))
        first, second = ((r['sentiment'], r['llm_label']) if old_first
                         else (r['llm_label'], r['sentiment']))
        sheets.append(dict(comment_id=r['comment_id'], split=r['split'], comment=r['comment'],
                           label_option_1=first, label_option_2=second, final_label=''))
        mapping.append(dict(comment_id=r['comment_id'], split=r['split'], old_label=r['sentiment'],
                            llm_label=r['llm_label'], label_option_1_source='old' if old_first else 'llm'))
    # Round-robin distribution differs in size by at most one, including empty sets.
    for index, path in enumerate(paths):
        write_csv(path, REVIEW_COLUMNS, sheets[index::3])
    write_csv(key, KEY_COLUMNS, mapping)
    print(f'{len(changed):,} disagreements requiring explicit human decisions.')
    print('Coordinator counts (do not send this output or the key to reviewers):')
    counts = Counter(r['split'] for r in changed)
    for split in ('train', 'validation', 'test'):
        print(f'  {split}: {counts[split]:,}')
    for (split, old, new), count in sorted(Counter(
            (r['split'], r['sentiment'], r['llm_label']) for r in changed).items()):
        print(f'  {split}: {old} -> {new}: {count:,}')
    print(f'Coordinator-only key: {key}')
    print('Give reviewers only the draft/approved guidelines and review_1.csv ... review_3.csv.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    try:
        make_sheets(load_dataset(), read_csv(LABEL_DIR / 'llm_labels.csv', ['comment_id', 'llm_label']))
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
