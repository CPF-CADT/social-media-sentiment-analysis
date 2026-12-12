"""Integrity checks for the label-fix workflow; no real API calls or human labels."""

import csv
import tempfile
import unittest
from pathlib import Path

from annotation.scripts.label_fix_common import load_dataset, read_csv, write_csv
from annotation._archive.make_agreement_sample import make_sample
from annotation.scripts.agreement_report import agreement_metrics, report


class DatasetTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.data = self.root / 'data.csv'
        self.splits = self.root / 'splits.csv'
        self.rows = [dict(comment_id=f'yt_{i}', comment=f'comment {i}',
                          sentiment=['Negative', 'Neutral', 'Positive'][i % 3])
                     for i in range(220)]
        write_csv(self.data, ['comment_id', 'comment', 'sentiment'], self.rows)
        write_csv(self.splits, ['comment_id', 'split', 'previously_retained'],
                  [dict(comment_id=r['comment_id'], split='test' if i < 210 else 'train',
                        previously_retained='False') for i, r in enumerate(self.rows)])

    def test_join_rejects_missing_split_ids(self):
        self.splits.unlink()
        write_csv(self.splits, ['comment_id', 'split', 'previously_retained'], [])
        with self.assertRaisesRegex(ValueError, 'IDs'):
            load_dataset(self.data, self.splits)

    def test_sample_is_blinded_deterministic_and_non_overwriting(self):
        rows = load_dataset(self.data, self.splits)
        first, second = self.root / 'one', self.root / 'two'
        make_sample(rows, first)
        make_sample(rows, second)
        a = read_csv(first / 'annotator_A.csv', ['comment_id', 'comment', 'label'])
        b = read_csv(first / 'annotator_B.csv', ['comment_id', 'comment', 'label'])
        self.assertEqual(a, b)
        self.assertEqual(a, read_csv(second / 'annotator_A.csv'))
        self.assertEqual(len(a), 200)
        self.assertEqual(len({r['comment_id'] for r in a}), 200)
        self.assertTrue(all(r['label'] == '' for r in a))
        self.assertTrue(all(int(r['comment_id'][3:]) < 210 for r in a))
        with self.assertRaises(FileExistsError):
            make_sample(rows, first)

    def test_agreement_known_confusion_and_kappa(self):
        result = agreement_metrics(['Negative', 'Neutral', 'Positive', 'Negative'],
                                   ['Negative', 'Positive', 'Positive', 'Neutral'])
        self.assertEqual(result['table'], [[1, 1, 0], [0, 0, 1], [0, 0, 1]])
        self.assertEqual(result['agreement'], .5)
        self.assertAlmostEqual(result['kappa'], 3 / 11)

    def test_report_rejects_unfilled_human_labels(self):
        rows = load_dataset(self.data, self.splits)
        folder = self.root / 'agreement'
        make_sample(rows, folder)
        with self.assertRaisesRegex(ValueError, 'human|label'):
            report(rows, folder, self.root / 'report.md')
        self.assertFalse((self.root / 'report.md').exists())

    def test_report_aligns_human_labels_by_id(self):
        rows = load_dataset(self.data, self.splits)
        folder = self.root / 'agreement'
        make_sample(rows, folder)
        original = {r['comment_id']: r['sentiment'] for r in rows}
        for name in ('A', 'B'):
            path = folder / f'annotator_{name}.csv'
            sheet = read_csv(path)
            # Synthetic fixture labels, only in the temporary test directory.
            for row in sheet:
                row['label'] = original[row['comment_id']]
            path.unlink()
            write_csv(path, ['comment_id', 'comment', 'label'], reversed(sheet))
        output = self.root / 'report.md'
        report(rows, folder, output)
        self.assertEqual(output.read_text().count('Agreement: 100.00%'), 3)
        self.assertEqual(output.read_text().count('kappa: 1.0000'), 3)


if __name__ == '__main__':
    unittest.main()
