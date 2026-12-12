"""Create two identical, blinded 200-comment test samples for independent humans."""

import argparse

from annotation.scripts.label_fix_common import AGREEMENT, load_dataset, require_new, sample_rows, write_csv


def make_sample(rows, output=AGREEMENT):
    paths = [output / f'annotator_{name}.csv' for name in ('A', 'B')]
    require_new(paths)
    sample = [dict(comment_id=r['comment_id'], comment=r['comment'], label='')
              for r in sample_rows(rows)]
    for path in paths:
        write_csv(path, ['comment_id', 'comment', 'label'], sample)
    print(f'Ready for humans: {len(sample)} test comments in each of {paths[0]} and {paths[1]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    try:
        make_sample(load_dataset())
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
