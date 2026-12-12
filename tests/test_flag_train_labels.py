"""OOF isolation, probability alignment and strict flag threshold checks."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from annotation._archive.flag_train_labels import training_frame, oof_probabilities, select_flags, flag_training
from annotation.scripts.label_fix_common import read_csv


class FlagTrainTest(unittest.TestCase):
    def rows(self):
        return [dict(comment_id=f'yt_{i}', comment=f'{word} repeated sample {i} ❤',
                     sentiment=label, split='train')
                for i, (label, word) in enumerate(
                    [(label, word) for _ in range(10) for label, word in
                     [('Negative', 'bad'), ('Neutral', 'question'), ('Positive', 'great')]])]

    def test_frame_excludes_all_holdouts_and_external_rows(self):
        rows = self.rows()
        rows += [dict(rows[0], comment_id='yt_test', split='test'),
                 dict(rows[0], comment_id='yt_val', split='validation'),
                 dict(rows[0], comment_id='amaanp_1')]
        frame = training_frame(rows)
        self.assertEqual(len(frame), 30)
        self.assertTrue(frame.comment_id.str.startswith('yt_').all())
        self.assertEqual(set(frame.split), {'train'})
        self.assertIn('❤', frame.text.iloc[0])

    def test_every_row_is_held_out_once_and_class_columns_are_aligned(self):
        frame = training_frame(self.rows())
        seen = []

        class RecordingModel:
            def __init__(self, lexicon):
                self.assert_lexicon = lexicon
                self.model = SimpleNamespace(classes_=np.array([2, 0, 1]))

            def fit(self, train, y):
                self.train_ids = set(train.comment_id)
                self.y = y
                return self

            def predict_proba(self, heldout):
                if self.assert_lexicon or self.train_ids & set(heldout.comment_id):
                    raise AssertionError('OOF leakage or unexpected lexicon features')
                seen.extend(heldout.comment_id)
                return np.tile([.7, .2, .1], (len(heldout), 1))

        probs = oof_probabilities(frame, model_type=RecordingModel)
        self.assertEqual(len(seen), len(frame))
        self.assertEqual(set(seen), set(frame.comment_id))
        np.testing.assert_allclose(probs, np.tile([.2, .1, .7], (len(frame), 1)))

    def test_flag_requires_both_disagreement_and_probability_below_threshold(self):
        frame = training_frame(self.rows()).iloc[:3]
        flags = select_flags(frame, np.array([[.249, .5, .251], [.5, .25, .25], [.33, .33, .34]]))
        self.assertEqual([r['comment_id'] for r in flags], ['yt_0'])
        self.assertEqual(json.loads(flags[0]['oof_probs']),
                         {'Negative': .249, 'Neutral': .5, 'Positive': .251})
        self.assertEqual(set(flags[0]), {'comment_id', 'comment', 'old_label', 'oof_probs'})

    def test_real_fold_models_write_only_flagged_training_ids(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / 'flags.csv'
            flag_training(self.rows(), output)
            self.assertTrue(output.exists())
            flags = read_csv(output, ['comment_id', 'comment', 'old_label', 'oof_probs'])
            self.assertTrue({r['comment_id'] for r in flags}.issubset({r['comment_id'] for r in self.rows()}))
            with self.assertRaises(FileExistsError):
                flag_training(self.rows(), output)
