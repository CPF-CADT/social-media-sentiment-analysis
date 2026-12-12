"""Human gates and conservation checks for review and v2 construction."""

import tempfile
import unittest
from pathlib import Path

from annotation.scripts.label_fix_common import read_csv, write_csv
from annotation._archive.make_review_sheets import make_sheets
from annotation.scripts.build_v2_dataset import build_v2, review_queue


class ReviewTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.review = self.root / 'review'
        self.rows = [dict(comment_id=f'yt_{i}', comment=f'unchanged text {i}',
                          sentiment='Negative', split=split)
                     for i, split in enumerate(['train', 'validation', 'test'])]
        self.rows.append(dict(comment_id='yt_unselected', comment='not selected',
                              sentiment='Negative', split='train'))
        self.rows.append(dict(comment_id='amaanp_1', comment='external',
                              sentiment='Negative', split='train'))
        self.labels = [dict(comment_id=f'yt_{i}', llm_label='Positive') for i in range(3)]

    def make(self):
        make_sheets(self.rows, self.labels, self.review, self.root / 'key.csv')

    def fill_synthetic_sheets(self):
        for path in sorted(self.review.glob('review_*.csv')):
            rows = read_csv(path)
            for row in rows:
                row['final_label'] = 'Neutral'  # Synthetic test fixture, never a real review.
            path.unlink()
            write_csv(path, ['comment_id', 'split', 'comment', 'label_option_1',
                             'label_option_2', 'final_label'], rows)

    def test_blinded_balanced_sheets_and_separate_key(self):
        self.make()
        sheets = [read_csv(p) for p in sorted(self.review.glob('review_*.csv'))]
        self.assertEqual([len(s) for s in sheets], [1, 1, 1])
        for r in sum(sheets, []):
            self.assertEqual(set(r), {'comment_id', 'split', 'comment', 'label_option_1',
                                     'label_option_2', 'final_label'})
            self.assertEqual(r['final_label'], '')
            self.assertEqual({r['label_option_1'], r['label_option_2']}, {'Negative', 'Positive'})
        self.assertTrue((self.root / 'key.csv').exists())
        with self.assertRaises(FileExistsError):
            self.make()

    def test_requires_full_holdout_labeling(self):
        with self.assertRaisesRegex(ValueError, 'validation|test|holdout'):
            make_sheets(self.rows, self.labels[:-1], self.review, self.root / 'key.csv')

    def test_build_blocks_blank_invalid_and_missing_reviews(self):
        self.make()
        with self.assertRaisesRegex(ValueError, 'final_label'):
            build_v2(self.rows, self.labels, self.review, self.root / 'v2.csv', self.root / 'changes.csv')
        self.assertFalse((self.root / 'v2.csv').exists())
        self.fill_synthetic_sheets()
        path = self.review / 'review_1.csv'
        original = path.read_bytes()
        path.unlink()
        write_csv(path, ['comment_id', 'split', 'comment', 'label_option_1', 'label_option_2', 'final_label'], [])
        with self.assertRaisesRegex(ValueError, 'missing|exactly'):
            build_v2(self.rows, self.labels, self.review, self.root / 'v2.csv', self.root / 'changes.csv')
        path.write_bytes(original)
        rows = read_csv(path)
        rows[0]['final_label'] = 'BAD'
        path.unlink()
        write_csv(path, list(rows[0]), rows)
        with self.assertRaisesRegex(ValueError, 'final_label'):
            build_v2(self.rows, self.labels, self.review, self.root / 'v2.csv', self.root / 'changes.csv')

    def test_duplicate_reviews_across_files_are_rejected(self):
        self.make()
        self.fill_synthetic_sheets()
        repeated = read_csv(self.review / 'review_1.csv')
        second = self.review / 'review_2.csv'
        rows = read_csv(second)
        second.unlink()
        write_csv(second, list(rows[0]), rows + repeated)
        with self.assertRaisesRegex(ValueError, 'Duplicate review'):
            build_v2(self.rows, self.labels, self.review, self.root / 'v2.csv', self.root / 'changes.csv')

    def test_changed_review_split_is_rejected(self):
        self.make()
        self.fill_synthetic_sheets()
        path = self.review / 'review_1.csv'
        rows = read_csv(path)
        rows[0]['split'] = 'tampered'
        path.unlink()
        write_csv(path, list(rows[0]), rows)
        with self.assertRaisesRegex(ValueError, 'content/options changed'):
            build_v2(self.rows, self.labels, self.review, self.root / 'v2.csv', self.root / 'changes.csv')

    def test_build_preserves_order_text_external_rows_and_records_changes(self):
        self.make()
        self.fill_synthetic_sheets()
        output, ledger = self.root / 'v2.csv', self.root / 'changes.csv'
        build_v2(self.rows, self.labels, self.review, output, ledger)
        result = read_csv(output)
        self.assertEqual([r['comment_id'] for r in result], [r['comment_id'] for r in self.rows])
        self.assertEqual([r['comment'] for r in result], [r['comment'] for r in self.rows])
        self.assertEqual(result[-1]['sentiment'], 'Negative')
        self.assertEqual(result[-2]['sentiment'], 'Negative')
        self.assertTrue(all(r['sentiment'] == 'Neutral' for r in result[:3]))
        self.assertEqual(len(read_csv(ledger)), 3)
        with self.assertRaises(FileExistsError):
            build_v2(self.rows, self.labels, self.review, output, ledger)

    def test_confidence_policy_imports_human_and_codex_decisions(self):
        unchanged_holdout = dict(comment_id='yt_low', comment='low-confidence holdout',
                                 sentiment='Negative', split='test')
        self.rows.append(unchanged_holdout)
        self.labels.append(dict(comment_id='yt_low', llm_label='Negative'))
        self.make()
        self.fill_synthetic_sheets()
        confidence = [dict(comment_id=label['comment_id'], confidence=level)
                      for label, level in zip(self.labels, ['high', 'high', 'medium', 'low'])]
        automatic = [dict(comment_id='yt_0', split='train', old_label='Negative',
                          new_label='Positive', confidence='high', source='codex_high_conf')]
        output, ledger = self.root / 'v2.csv', self.root / 'changes.csv'

        with self.assertRaisesRegex(ValueError, 'Unexpected review ID: yt_0'):
            build_v2(self.rows, self.labels, self.review, output, ledger,
                     confidence=confidence, auto_accepted=automatic)
        for path in sorted(self.review.glob('review_*.csv')):
            rows = read_csv(path)
            if rows[0]['comment_id'] == 'yt_0':
                review_path = path
                low_review = dict(comment_id='yt_low', split='test', comment=unchanged_holdout['comment'],
                                  label_option_1='Negative', label_option_2='Negative', final_label='')
                path.unlink()
                write_csv(path, list(low_review), [low_review])
                break
        with self.assertRaisesRegex(ValueError, 'yt_low: blank or invalid final_label'):
            build_v2(self.rows, self.labels, self.review, output, ledger,
                     confidence=confidence, auto_accepted=automatic)
        self.assertFalse(output.exists())
        self.assertFalse(ledger.exists())

        low_review['final_label'] = 'Neutral'
        review_path.unlink()
        write_csv(review_path, list(low_review), [low_review])
        build_v2(self.rows, self.labels, self.review, output, ledger,
                 confidence=confidence, auto_accepted=automatic)
        self.assertEqual([r['sentiment'] for r in read_csv(output)],
                         ['Positive', 'Neutral', 'Neutral', 'Negative', 'Negative', 'Neutral'])
        self.assertEqual([(r['comment_id'], r['source']) for r in read_csv(ledger)],
                         [('yt_0', 'codex_high_conf'), ('yt_1', 'human'),
                          ('yt_2', 'human'), ('yt_low', 'human')])

    def test_confidence_policy_rejects_missing_or_tampered_auto_acceptances(self):
        confidence = [dict(comment_id=label['comment_id'], confidence='high')
                      for label in self.labels]
        automatic = dict(comment_id='yt_0', split='train', old_label='Negative',
                         new_label='Positive', confidence='high', source='codex_high_conf')
        for accepted in ([], [dict(automatic, new_label='Neutral')],
                         [automatic, dict(automatic, comment_id='yt_1', split='validation')]):
            with self.subTest(accepted=accepted):
                with self.assertRaisesRegex(ValueError, '(?i)auto-accepted'):
                    review_queue(self.rows, self.labels, confidence, accepted)

    def test_codex_only_requires_exact_youtube_coverage_and_skips_review(self):
        labels = [*self.labels, dict(comment_id='yt_unselected', llm_label='Negative')]
        output, ledger = self.root / 'v2.csv', self.root / 'changes.csv'
        for invalid in (self.labels, [*labels, labels[0]],
                        [*labels, dict(comment_id='amaanp_1', llm_label='Positive')],
                        [dict(labels[0], llm_label='BAD'), *labels[1:]]):
            with self.assertRaisesRegex(ValueError, 'every yt_ row'):
                build_v2(self.rows, invalid, self.review, output, ledger, codex_only=True)
            self.assertFalse(output.exists())
            self.assertFalse(ledger.exists())
        build_v2(self.rows, labels, self.review, output, ledger, codex_only=True)
        self.assertEqual([r['sentiment'] for r in read_csv(output)],
                         ['Positive', 'Positive', 'Positive', 'Negative', 'Negative'])
        self.assertEqual([(r['comment_id'], r['source']) for r in read_csv(ledger)],
                         [('yt_0', 'codex'), ('yt_1', 'codex'), ('yt_2', 'codex')])
