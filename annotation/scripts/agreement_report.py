"""Report agreement only after both independent humans complete their CSVs."""

import argparse
from collections import Counter

try:
    from .label_fix_common import (AGREEMENT, LABELS, RESULTS, load_dataset, read_csv,
                                   require_new, sample_rows, validate_labels)
except ImportError:
    from label_fix_common import (AGREEMENT, LABELS, RESULTS, load_dataset, read_csv,
                                  require_new, sample_rows, validate_labels)


def agreement_metrics(reference, comparison):
    if not reference or len(reference) != len(comparison):
        raise ValueError('Agreement requires equally sized nonempty label lists')
    table = [[sum(a == x and b == y for a, b in zip(reference, comparison))
              for y in LABELS] for x in LABELS]
    n = len(reference)
    observed = sum(table[i][i] for i in range(3)) / n
    a, b = Counter(reference), Counter(comparison)
    expected = sum(a[label] * b[label] for label in LABELS) / (n * n)
    kappa = (observed - expected) / (1 - expected) if expected < 1 else None
    return dict(agreement=observed, kappa=kappa, table=table)


def report(rows, folder=AGREEMENT, output=RESULTS / 'agreement_report.md'):
    expected = {r['comment_id']: r for r in sample_rows(rows)}
    labels = []
    for name in ('A', 'B'):
        sheet = read_csv(folder / f'annotator_{name}.csv', ['comment_id', 'comment', 'label'])
        validate_labels(sheet, expected, 'label')
        if any(r['comment'] != expected[r['comment_id']]['comment'] for r in sheet):
            raise ValueError(f'Annotator {name}: comment text changed')
        labels.append({r['comment_id']: r['label'] for r in sheet})
    original = [r['sentiment'] for r in expected.values()]
    a, b = ([label_map[cid] for cid in expected] for label_map in labels)
    lines = ['# Human agreement check', '', '200 yt_ test comments; random seed 42.', '',
             'Confusion tables: rows = reference, columns = comparison.', '']
    for title, reference, comparison in [('A vs dataset', original, a),
                                         ('B vs dataset', original, b), ('A vs B', a, b)]:
        result = agreement_metrics(reference, comparison)
        kappa = f"{result['kappa']:.4f}" if result['kappa'] is not None else 'undefined (constant labels)'
        lines += [f'## {title}', '', f"Agreement: {result['agreement']:.2%}; Cohen’s kappa: {kappa}.", '',
                  '| Reference / comparison | Negative | Neutral | Positive |',
                  '|---|---:|---:|---:|']
        lines += [f"| {label} | {' | '.join(map(str, counts))} |"
                  for label, counts in zip(LABELS, result['table'])]
        lines.append('')
    require_new([output])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text('\n'.join(lines), encoding='utf-8')
    print(f'Saved {output}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    try:
        report(load_dataset())
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
