"""Offline Groq errors, pacing and resumability: no network calls or real waits."""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from annotation._archive import llm_relabel as labeling
from annotation.scripts.label_fix_common import read_csv


class APIError(Exception):
    def __init__(self, status, message='temporary limit', headers=None):
        super().__init__(message)
        self.status_code = status
        self.response = SimpleNamespace(headers=headers or {})
        self.body = {'error': {'message': message}}


class FreeTierTest(unittest.TestCase):
    def setUp(self):
        self.rows = [dict(comment_id=f'yt_{i}', comment=f'fixture {i}', split='test',
                          sentiment='Negative') for i in range(2)]

    @staticmethod
    def valid(messages):
        comments = json.loads(messages[1]['content'])
        return json.dumps([dict(comment_id=r['comment_id'], llm_label='Neutral') for r in comments])

    def test_both_json_shapes_have_identical_strict_validation(self):
        good = [dict(comment_id='yt_0', llm_label='Positive')]
        self.assertEqual(labeling.parse_response(json.dumps(good), ['yt_0']), good)
        invalid = [[], good + good, [dict(comment_id='extra', llm_label='Neutral')],
                   [dict(comment_id='yt_0', llm_label='neutral')],
                   [dict(comment_id=0, llm_label='Positive')], [None],
                   [dict(good[0], explanation='not allowed')],
                   [dict(comment_id='yt_0', sentiment='Positive')]]
        for rows in invalid:
            for payload in [rows, {'labels': rows}]:
                with self.subTest(payload=payload), self.assertRaises(ValueError):
                    labeling.parse_response(json.dumps(payload), ['yt_0'])
        with self.assertRaises(ValueError):
            labeling.parse_response(json.dumps({'labels': good, 'extra': True}), ['yt_0'])

    def test_rate_limits_wait_without_using_validation_retries(self):
        effects = iter([APIError(429, headers={'retry-after': '2.5'}), '{"labels": []}',
                        APIError(429), APIError(429, headers={'Retry-After': '1'}), None])
        calls, waits = [], []

        def request(messages):
            calls.append(messages)
            effect = next(effects)
            if isinstance(effect, Exception):
                raise effect
            return self.valid(messages) if effect is None else effect

        with tempfile.TemporaryDirectory() as folder:
            with self.assertLogs('annotation._archive.llm_relabel', level='WARNING') as logs:
                labeling.relabel(self.rows, 'rules', Path(folder), 'offline', request,
                                  retries=2, pause=0, sleep=waits.append)
            self.assertEqual(len(calls), 5)
            self.assertEqual(waits, [2.5, 2, 60, 1])
            for seconds in ('2.5', '60', '1'):
                self.assertIn(f'rate limited, waiting {seconds}s', '\n'.join(logs.output))
            self.assertEqual(len(read_csv(Path(folder) / 'llm_labels.csv')), 2)

    def test_daily_and_payload_errors_stop_once_and_preserve_saved_batches(self):
        daily = 'Daily limit reached, rerun the same command later to resume'
        cases = [(429, 'Rate limit reached on tokens per day (TPD)', daily),
                 (429, 'Rate limit reached on requests per day (RPD)', daily),
                 (429, 'Your daily token limit is reached', daily),
                 (413, 'Payload Too Large', '--batch-size')]
        for status, message, expected in cases:
            with self.subTest(message=message), tempfile.TemporaryDirectory() as folder:
                output, calls, waits = Path(folder), [], []

                def request(messages):
                    calls.append(messages)
                    if len(calls) == 1:
                        return self.valid(messages)
                    raise APIError(status, message, {'retry-after': '86400'})

                with self.assertRaisesRegex(ValueError, expected):
                    labeling.relabel(self.rows, 'rules', output, 'offline', request,
                                      batch_size=1, pause=0, sleep=waits.append)
                self.assertEqual(len(calls), 2)
                self.assertEqual(waits, [])
                saved = (output / 'batch_0001.csv').read_bytes()
                self.assertFalse((output / 'batch_0002.csv').exists())
                self.assertFalse((output / 'llm_labels.csv').exists())
                resumed = []

                def resume(messages):
                    resumed.extend(r['comment_id'] for r in json.loads(messages[1]['content']))
                    return self.valid(messages)

                labeling.relabel(self.rows, 'rules', output, 'offline', resume,
                                  batch_size=1, pause=0, sleep=waits.append)
                self.assertEqual(resumed, ['yt_1'])
                self.assertEqual((output / 'batch_0001.csv').read_bytes(), saved)

    def test_retry_after_invalid_values_fall_back_and_http_dates_are_supported(self):
        for value in ('invalid', '-1', 'nan', 'inf'):
            with self.subTest(value=value):
                self.assertEqual(labeling.retry_delay(APIError(429, headers={'retry-after': value})), 60)
        self.assertEqual(labeling.retry_delay(APIError(
            429, headers={'Retry-After': 'Sat, 01 Jan 2000 00:00:00 GMT'})), 0)

    def test_pause_only_between_new_successes_and_runtime_knobs_do_not_change_manifest(self):
        waits = []
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)
            printed = io.StringIO()

            def request(messages):
                self.assertIn('2 batches', printed.getvalue())
                self.assertIn('tokens/request', printed.getvalue())
                return self.valid(messages)

            with contextlib.redirect_stdout(printed):
                labeling.relabel(self.rows, 'rules', output, 'offline', request,
                                  batch_size=1, sleep=waits.append)
            self.assertEqual(waits, [5])
            manifest = (output / 'manifest.json').read_bytes()
            self.assertTrue({'pause', 'retries', 'max_completion_tokens'}.isdisjoint(json.loads(manifest)))
            labeling.relabel(self.rows, 'rules', output, 'offline',
                              lambda _: self.fail('Cached batches must not be requested'),
                              batch_size=1, pause=20, retries=9, max_completion_tokens=8000,
                              sleep=lambda _: self.fail('Cached batches must not be paced'))
            self.assertEqual((output / 'manifest.json').read_bytes(), manifest)
            for changed in [dict(model='different'), dict(batch_size=2),
                            dict(guidelines='changed'), dict(rows=[dict(self.rows[0], comment='changed'), self.rows[1]])]:
                kwargs = dict(rows=self.rows, guidelines='rules', output=output, model='offline',
                              request=self.valid, batch_size=1, pause=0)
                kwargs.update(changed)
                with self.subTest(changed=changed), self.assertRaisesRegex(ValueError, 'changed'):
                    labeling.relabel(**kwargs)
            original_messages = labeling.make_messages

            def changed_prompt(*args):
                messages = original_messages(*args)
                messages[0]['content'] += ' altered prompt'
                return messages

            with patch.object(labeling, 'make_messages', side_effect=changed_prompt), \
                 self.assertRaisesRegex(ValueError, 'changed'):
                labeling.relabel(self.rows, 'rules', output, 'offline', self.valid, batch_size=1)

    def test_cli_passes_default_and_custom_runtime_controls(self):
        for argv, budget, pause_seconds in [([], 3000, 5),
                                            (['--max-completion-tokens', '1500', '--pause', '1.5'], 1500, 1.5)]:
            with self.subTest(argv=argv):
                captured = {}

                def create(**kwargs):
                    captured.update(kwargs)
                    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='[]'))])

                client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

                def run(*args, **kwargs):
                    self.assertEqual(kwargs['pause'], pause_seconds)
                    self.assertEqual(kwargs['max_completion_tokens'], budget)
                    args[4]([])

                with patch('sys.argv', ['llm_relabel.py', *argv]), \
                     patch.dict('os.environ', {'GROQ_API_KEY': 'offline-fixture'}), \
                     patch.dict('sys.modules', {'groq': SimpleNamespace(Groq=lambda **_: client)}), \
                     patch.object(labeling, 'load_dataset', return_value=self.rows), \
                     patch.object(labeling, 'select_targets', return_value=self.rows), \
                     patch.object(labeling, 'relabel', side_effect=run):
                    labeling.main()
                self.assertEqual(captured['max_completion_tokens'], budget)

    def test_invalid_runtime_values_fail_before_request(self):
        with tempfile.TemporaryDirectory() as folder:
            for settings in [dict(pause=-1), dict(pause=float('nan')), dict(pause=float('inf')),
                             dict(max_completion_tokens=0)]:
                with self.subTest(settings=settings), self.assertRaises(ValueError):
                    labeling.relabel(self.rows, 'rules', Path(folder), 'offline',
                                      lambda _: self.fail('Invalid settings must fail first'), **settings)

    def test_cli_exits_cleanly_on_daily_limit_or_payload_too_large(self):
        for status, message, expected in [(429, 'daily request limit reached', 'Daily limit reached'),
                                          (413, 'Payload Too Large', 'lower --batch-size')]:
            with self.subTest(status=status), tempfile.TemporaryDirectory() as folder:
                calls = []

                def create(**_):
                    calls.append(None)
                    raise APIError(status, message)

                client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
                stderr = io.StringIO()
                with patch('sys.argv', ['llm_relabel.py', '--output-dir', folder]), \
                     patch.dict('os.environ', {'GROQ_API_KEY': 'offline-fixture'}), \
                     patch.dict('sys.modules', {'groq': SimpleNamespace(Groq=lambda **_: client)}), \
                     patch.object(labeling, 'load_dataset', return_value=self.rows), \
                     patch.object(labeling, 'select_targets', return_value=self.rows), \
                     contextlib.redirect_stderr(stderr), contextlib.redirect_stdout(io.StringIO()), \
                     self.assertRaises(SystemExit) as stopped:
                    labeling.main()
                self.assertEqual(stopped.exception.code, 2)
                self.assertEqual(len(calls), 1)
                self.assertIn(expected, stderr.getvalue())
                self.assertNotIn('Traceback', stderr.getvalue())
