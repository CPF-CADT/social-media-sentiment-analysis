"""Offline tests: no real labeling calls and no completed human annotations."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from annotation._archive.llm_relabel import make_messages, parse_response, relabel, select_targets
from annotation._archive import llm_relabel
from annotation.scripts.label_fix_common import read_csv


class RelabelTest(unittest.TestCase):
    def setUp(self):
        self.rows = [dict(comment_id=f'yt_{i}', comment=f'text {i}',
                          sentiment='Negative', split=split)
                     for i, split in enumerate(['train', 'validation', 'test'])]
        self.rows += [dict(comment_id='amaanp_1', comment='external',
                           sentiment='Negative', split='train')]

    def test_selects_full_holdouts_and_only_flagged_train(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'flags.csv'
            path.write_text('comment_id,comment,old_label,oof_probs\n', encoding='utf-8')
            self.assertEqual([r['split'] for r in select_targets(self.rows, path)],
                             ['validation', 'test'])
            self.assertEqual(len(select_targets(self.rows, path, all_train=True)), 3)

    def test_payload_never_contains_source_labels_or_predictions(self):
        messages = make_messages('DRAFT rules', self.rows[:1])
        payload = json.dumps(messages)
        self.assertNotIn('sentiment', payload)
        self.assertNotIn('Negative', payload)
        self.assertNotIn('oof_probs', payload)
        self.assertNotIn('split', payload)
        self.assertIn('text 0', payload)

    def test_rejects_duplicate_missing_extra_ids_and_invalid_labels(self):
        good = dict(comment_id='yt_0', llm_label='Neutral')
        for labels in [[], [good, good], [dict(comment_id='other', llm_label='Neutral')],
                       [dict(comment_id='yt_0', llm_label='positive')]]:
            with self.subTest(labels=labels), self.assertRaises(ValueError):
                parse_response(json.dumps({'labels': labels}), ['yt_0'])

    def test_gpt_oss_request_sets_budget_and_reads_only_content(self):
        captured = {}

        class Message:
            content = 'comment_id,sentiment\nyt_0,Neutral\n'

            @property
            def reasoning(self):
                raise AssertionError('Reasoning must not be accessed')

        def create(**kwargs):
            captured.update(kwargs)
            return SimpleNamespace(choices=[SimpleNamespace(message=Message())])

        client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
        messages = make_messages('unchanged rules', self.rows[:1])
        content = llm_relabel.request_content(client, 'openai/gpt-oss-120b', messages)
        self.assertEqual(content, Message.content)
        self.assertEqual(captured['reasoning_effort'], 'low')
        self.assertEqual(captured['max_completion_tokens'], 3000)
        self.assertIs(captured['messages'], messages)
        captured.clear()
        llm_relabel.request_content(client, 'llama-3.3-70b-versatile', messages)
        self.assertNotIn('reasoning_effort', captured)

    def test_csv_preamble_is_removed_and_100_labels_are_aligned_by_id(self):
        ids = [f'yt_{i}' for i in range(100)]
        raw = '<think>unstructured preamble</think>\n```csv\ncomment_id,sentiment\r\n'
        raw += ''.join(f'{cid},Neutral\r\n' for cid in reversed(ids))
        labels = parse_response(raw, ids)
        self.assertEqual([r['comment_id'] for r in labels], ids)
        self.assertTrue(all(r['llm_label'] == 'Neutral' for r in labels))

    def test_csv_still_rejects_duplicate_missing_extra_ids_and_invalid_labels(self):
        invalid = ['yt_0,Neutral\nyt_0,Positive\n', '', 'other,Neutral\n',
                   'yt_0,positive\n', 'yt_0,Neutral,unexpected\n', 'yt_0\n',
                   'yt_0,"unterminated\n']
        for records in invalid:
            with self.subTest(records=records), self.assertRaises(ValueError):
                parse_response('prefix\ncomment_id,sentiment\n' + records, ['yt_0'])

    def test_failed_content_logs_only_first_500_characters_then_retries(self):
        prefix = 'diagnostic' + 'x' * 490
        self.assertEqual(len(prefix), 500)
        responses = iter([prefix + 'TAIL_MUST_NOT_BE_LOGGED',
                          'preamble\ncomment_id,sentiment\nyt_0,Neutral\n'])
        with tempfile.TemporaryDirectory() as folder:
            with self.assertLogs('annotation._archive.llm_relabel', level='WARNING') as captured:
                relabel(self.rows[:1], 'draft', Path(folder), 'offline-test',
                        lambda _: next(responses), sleep=lambda _: None)
            log = '\n'.join(captured.output)
            self.assertIn(prefix, log)
            self.assertNotIn('TAIL_MUST_NOT_BE_LOGGED', log)
            self.assertEqual(read_csv(Path(folder) / 'llm_labels.csv'),
                             [dict(comment_id='yt_0', llm_label='Neutral')])

    def test_api_failure_does_not_log_exception_details_or_stale_content(self):
        attempts = []

        def request(_):
            attempts.append(None)
            if len(attempts) == 1:
                return 'FIRST_INVALID_CONTENT'
            if len(attempts) == 2:
                raise RuntimeError('REQUEST_DETAILS_NOT_FOR_LOGS')
            return 'comment_id,sentiment\nyt_0,Neutral\n'

        with tempfile.TemporaryDirectory() as folder:
            with self.assertLogs('annotation._archive.llm_relabel', level='WARNING') as captured:
                relabel(self.rows[:1], 'draft', Path(folder), 'offline-test', request,
                        sleep=lambda _: None)
            log = '\n'.join(captured.output)
            self.assertEqual(log.count('FIRST_INVALID_CONTENT'), 1)
            self.assertIn('<no message.content received>', log)
            self.assertNotIn('REQUEST_DETAILS_NOT_FOR_LOGS', log)

    def test_failed_batch_retries_then_resumes_without_another_call(self):
        calls = []

        def request(messages):
            calls.append(messages)
            if len(calls) == 1:
                return '{"labels": []}'
            records = json.loads(messages[1]['content'])
            return json.dumps({'labels': [dict(comment_id=r['comment_id'], llm_label='Neutral')
                                          for r in records]})

        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            relabel(self.rows[:2], 'draft', folder, 'offline-test', request, sleep=lambda _: None)
            relabel(self.rows[:2], 'draft', folder, 'offline-test',
                    lambda _: self.fail('A saved batch must not be sent again'))
            self.assertEqual(len(calls), 2)
            self.assertEqual(len(read_csv(folder / 'llm_labels.csv')), 2)
            with self.assertRaisesRegex(ValueError, 'changed|different'):
                relabel(self.rows[:2], 'changed rules', folder, 'offline-test', request)
