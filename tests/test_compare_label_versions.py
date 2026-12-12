"""Fixed cohorts, human provenance and validation-only cutoff selection."""

import unittest
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

from annotation.scripts.compare_label_versions import confidence_cutoff, evaluate_combinations, metrics, validate_v2_rows, fit_ensemble, write_report
from annotation.scripts.compare_label_versions import full_old_test


class CompareTest(unittest.TestCase):
    def frame(self, prefix):
        return pd.DataFrame([dict(comment_id=f'{prefix}_{i}', comment=word, raw=word,
                                  text=word, sentiment=label, y=i)
                             for i, (label, word) in enumerate(
                                 [('Negative', 'bad'), ('Neutral', 'ordinary'), ('Positive', 'great')])])

    def test_cutoff_uses_original_grid_and_fallback(self):
        proba = np.array([[.6, .2, .2], [.7, .2, .1], [.01, .98, .01]])
        y = np.array([2, 0, 1])
        self.assertAlmostEqual(confidence_cutoff(y, proba), .6000000000000001)
        self.assertEqual(confidence_cutoff(np.array([1, 1, 0]), proba), .99)

    def test_v2_conserves_ids_text_external_labels_and_human_decisions(self):
        old = [dict(comment_id='yt_a', comment='same', sentiment='Negative', split='test'),
               dict(comment_id='amaanp_a', comment='external', sentiment='Negative', split='train')]
        new = [dict(comment_id='yt_a', comment='same', sentiment='Positive'),
               dict(comment_id='amaanp_a', comment='external', sentiment='Negative')]
        ledger = [dict(comment_id='yt_a', split='test', old_label='Negative', new_label='Positive',
                       source='human')]
        decisions = {'yt_a': ('Positive', 'human')}
        self.assertEqual(validate_v2_rows(old, new, ledger, decisions)['yt_a'], 'Positive')
        for bad in [list(reversed(new)), [dict(new[0], comment='changed'), new[1]],
                    [new[0], dict(new[1], sentiment='Positive')]]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_v2_rows(old, bad, ledger, decisions)
        with self.assertRaisesRegex(ValueError, 'human'):
            validate_v2_rows(old, new, ledger, {})
        with self.assertRaisesRegex(ValueError, 'ledger'):
            validate_v2_rows(old, new, [], decisions)
        with self.assertRaisesRegex(ValueError, 'ledger'):
            validate_v2_rows(old, new, [dict(ledger[0], source='codex_high_conf')], decisions)

    def test_four_combinations_refit_twice_and_match_evaluation_label_versions(self):
        train, val, test = [self.frame(prefix) for prefix in ('train', 'val', 'test')]
        new = {r.comment_id: ['Positive', 'Negative', 'Neutral'][r.y]
               for frame in (train, val, test) for r in frame.itertuples()}
        called = []
        old_probs = np.array([[.9, .05, .05], [.05, .9, .05], [.05, .05, .9]])

        def fit_predict(frame, validation, testing):
            called.append(frame.y.tolist())
            self.assertEqual(validation.comment_id.tolist(), val.comment_id.tolist())
            self.assertEqual(testing.comment_id.tolist(), test.comment_id.tolist())
            return old_probs.copy(), old_probs.copy()

        result = evaluate_combinations((train, val, test), new, fit_predict=fit_predict)
        self.assertEqual(called, [[0, 1, 2], [2, 0, 1]])
        self.assertEqual([r['name'] for r in result], ['A', 'B', 'C', 'D'])
        self.assertEqual([r['accuracy'] for r in result], [1, 0, 1, 0])
        self.assertEqual([r['cutoff'] for r in result], [.5, .99, .5, .99])
        self.assertEqual([r['coverage'] for r in result], [1, 0, 1, 0])
        self.assertEqual(train.y.tolist(), [0, 1, 2])

    def test_empty_confident_selection_is_reported_without_nan_accuracy(self):
        result = metrics(np.array([0]), np.array([[.4, .3, .3]]), .99)
        self.assertIsNone(result['confident_accuracy'])
        self.assertEqual(result['coverage'], 0)
        self.assertEqual(set(result['classes']), {'Negative', 'Neutral', 'Positive'})

    def test_agreement_training_scores_every_old_test_row(self):
        train = self.frame('yt_train')
        train.loc[2, 'comment_id'] = 'amaanp_train'
        val, test = self.frame('val'), self.frame('test')
        original_test_rows = [dict(row, split='test') for row in test.to_dict('records')]
        original_test_rows.append(dict(original_test_rows[0], comment_id='yt_duplicate'))
        entire_test = full_old_test(original_test_rows)
        new = {r.comment_id: r.sentiment for frame in (train, val, test) for r in frame.itertuples()}
        new['yt_train_1'] = 'Positive'
        new.update({r.comment_id: 'Positive' for r in val.itertuples()})
        calls = []

        def fit_predict(training, validation, testing):
            calls.append((training.comment_id.tolist(), testing.comment_id.tolist()))
            return np.eye(3)[validation.y], np.eye(3)[testing.y]

        results = evaluate_combinations((train, val, test), new, fit_predict=fit_predict,
                                        agreement_test=entire_test)
        self.assertEqual(calls[-1], (['yt_train_0'], ['test_0', 'test_1', 'test_2', 'yt_duplicate']))
        result = results[-1]
        self.assertEqual(result['name'], 'E')
        self.assertEqual(result['test_count'], 4)
        self.assertEqual(result['cutoff'], .5)
        self.assertEqual(result['confident_accuracy'], 1)

    def test_real_imported_ensemble_trains_and_normalizes_probabilities(self):
        frame = self.frame('train')
        train = pd.concat([frame.assign(comment_id=lambda x: x.comment_id + str(i)) for i in range(5)], ignore_index=True)
        validation, test = self.frame('val'), self.frame('test')
        val_probs, test_probs = fit_ensemble(train, validation, test)
        self.assertEqual(val_probs.shape, (3, 3))
        np.testing.assert_allclose(test_probs.sum(axis=1), 1)

    def test_report_has_one_table_with_all_combinations_metrics_and_change_counts(self):
        parts = tuple(self.frame(prefix) for prefix in ('train', 'validation', 'test'))
        rows = [dict(row, split=split) for split, frame in zip(('train', 'validation', 'test'), parts)
                for row in frame.to_dict('records')]
        new = {r['comment_id']: r['sentiment'] for r in rows}
        result = evaluate_combinations(parts, new, fit_predict=lambda *args: (np.eye(3), np.eye(3)))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'comparison.md'
            write_report(result, rows, new, parts, path, {'synthetic fixture': 'no real data'})
            text = path.read_text(encoding='utf-8')
            self.assertEqual(sum(line.startswith('|---') for line in text.splitlines()), 1)
            self.assertTrue(all(f'| {name} |' in text for name in 'ABCD'))
            self.assertIn('Negative P/R/F1', text)
            self.assertIn('train=0, validation=0, test=0', text)
            self.assertIn('B − A:', text)
            self.assertIn('D − B:', text)
