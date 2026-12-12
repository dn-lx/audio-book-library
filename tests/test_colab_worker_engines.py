import hashlib
import json
import os
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import scripts.colab_worker as cw
from tests.colab_worker_helpers import RunsWorkerJob, _write_wav


class ColabWorkerEngineTests(RunsWorkerJob, unittest.TestCase):
    def _env(self, **values):
        env = {k: v for k, v in os.environ.items() if k not in ("DASHSCOPE_API_KEY", "ALIBABA_TTS_BASE_URL", "ALIBABA_TTS_VOICE")}
        env.update(values)
        return mock.patch.dict(os.environ, env, clear=True)

    def test_uses_cn_synthesize_without_alibaba_config(self):
        with self._env(), mock.patch.object(cw.at, "synthesize") as ali:
            uploads, synth, error = self._run(lambda a, s, j, **f: None)
        self.assertIsNone(error)
        self.assertEqual(len(synth), 3)
        ali.assert_not_called()

    def test_uses_alibaba_when_configured(self):
        calls: list[tuple] = []
        patches: list[dict] = []

        def fake_ali(config, text, target, instruction):
            calls.append((config["voice"], text, instruction))
            _write_wav(Path(target), 0.2)

        env = {"DASHSCOPE_API_KEY": "sk-fake", "ALIBABA_TTS_BASE_URL": "https://fake.ap-southeast-1.maas.aliyuncs.com"}
        with self._env(**env), mock.patch.object(cw.at, "synthesize", side_effect=fake_ali), mock.patch.object(cw.cn, "build_audio_book_bundle", wraps=cw.cn.build_audio_book_bundle) as bundle:
            uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f), engine="qwen-audio-plus")
        self.assertIsNone(error)
        self.assertEqual(synth, [])
        self.assertEqual(len(calls), 3)
        self.assertEqual(calls[0], ("longanhuan_v3.1", "One.", cw.cn.VOICE_PRESETS["stoic-calm"]["description"]))
        self.assertEqual(bundle.call_args[0][3], "Stoic Calm")
        self.assertEqual(patches[-1]["status"], "ready")
        self.assertEqual(patches[-1]["engineUsed"], "qwen-audio-plus")
        self.assertIsInstance(patches[-1]["computeSeconds"], float)
        self.assertTrue(all(p["engineUsed"] == "qwen-audio-plus" for p in patches))

    _ALIBABA_ENV = {"DASHSCOPE_API_KEY": "sk-fake", "ALIBABA_TTS_BASE_URL": "https://fake.ap-southeast-1.maas.aliyuncs.com"}

    def test_voice_sample_or_other_engine_bypasses_alibaba(self):
        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / "sample.wav"
            _write_wav(sample)
            for options in ({"voice_sample": sample, "engine": "qwen"}, {"engine": "other"}, {"engine": "qwen"}):
                with self._env(**self._ALIBABA_ENV), mock.patch.object(cw.at, "synthesize") as ali:
                    uploads, synth, error = self._run(lambda a, s, j, **f: None, **options)
                self.assertIsNone(error)
                self.assertEqual(len(synth), 3)
                ali.assert_not_called()

    def test_preset_labels_hide_engine_and_sample_details(self):
        self.assertEqual(cw._humanize_preset("british-editorial", False), "British Editorial")
        self.assertEqual(cw._humanize_preset("stoic-calm", True), "Custom Voice")

    def test_chunk_cache_keys(self):
        def run_keys(env):
            targets: list[str] = []

            def fake_ali(config, text, target, instruction):
                targets.append(Path(target).name)
                _write_wav(Path(target), 0.2)

            with self._env(**env), mock.patch.object(cw.at, "synthesize", side_effect=fake_ali):
                uploads, synth, error = self._run(lambda a, s, j, **f: None, chunks=("One.",), targets=targets, engine=engine)
            self.assertIsNone(error)
            self.assertEqual(len(targets), 1)
            return targets[0].split(".")[0]

        engine = "qwen"
        existing = run_keys({})
        engine = "qwen-audio-plus"
        first = run_keys({**self._ALIBABA_ENV, "ALIBABA_TTS_VOICE": "voice-a"})
        second = run_keys({**self._ALIBABA_ENV, "ALIBABA_TTS_VOICE": "voice-b"})
        expected = hashlib.sha256(json.dumps(["One.", "qwen", "stoic-calm", "", "v1"], ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(existing, expected)
        self.assertEqual(len({existing, first, second}), 3)

    def test_unusable_alibaba_fails_job_without_other_engine(self):
        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / "sample.wav"
            _write_wav(sample)
            cases = (
                ({}, {}),
                ({"DASHSCOPE_API_KEY": "sk-fake"}, {}),
                ({**self._ALIBABA_ENV, "ALIBABA_TTS_BASE_URL": "https://example.com"}, {}),
                (self._ALIBABA_ENV, {"allow_alibaba": False}),
                (self._ALIBABA_ENV, {"voice_sample": sample}),
            )
            for env, options in cases:
                patches: list[dict] = []
                calls: list[list[str]] = []
                with self._env(**env), mock.patch.object(cw.at, "synthesize") as ali:
                    uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f), engine="qwen-audio-plus", synthesize_missing=self._hook(calls), **options)
                self.assertIsInstance(error, cw.at.AlibabaConfigError)
                self.assertEqual((uploads, synth, calls), ([], [], []))
                ali.assert_not_called()
                self.assertEqual(patches, [{"status": "failed", "error": cw.ALIBABA_UNAVAILABLE}])

    def test_alibaba_failure_marks_failed_without_other_engine(self):
        patches: list[dict] = []
        calls: list[list[str]] = []
        boom = cw.at.AlibabaTTSError("Hosted voice unavailable.")
        with self._env(**self._ALIBABA_ENV), mock.patch.object(cw.at, "synthesize", side_effect=boom):
            uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f), engine="qwen-audio-plus", synthesize_missing=self._hook(calls))
        self.assertIs(error, boom)
        self.assertEqual((uploads, synth, calls), ([], [], []))
        self.assertEqual(patches[-1], {"status": "failed", "error": "Hosted voice unavailable."})

    def test_job_closed_propagates_for_alibaba(self):
        patches: list[dict] = []
        fallback = mock.Mock()

        def fake_patch(a, s, j, **f):
            patches.append(f)
            raise urllib.error.HTTPError("u", 409, "Conflict", {}, None)

        with self._env(**self._ALIBABA_ENV), mock.patch.object(cw.at, "synthesize") as ali:
            uploads, synth, error = self._run(fake_patch, engine="qwen-audio-plus", fallback_synthesize_missing=fallback)
        self.assertIsInstance(error, cw.JobClosedError)
        ali.assert_not_called()
        fallback.assert_not_called()
        self.assertEqual((uploads, synth), ([], []))
        self.assertNotIn("failed", [p["status"] for p in patches])

    def test_missing_or_invalid_alibaba_config_uses_gpu_fallback(self):
        for env in ({}, {"DASHSCOPE_API_KEY": "sk-fake"}):
            with self.subTest(config_present=bool(env)):
                patches, calls = [], []
                with self._env(**env), mock.patch.object(cw.at, "synthesize") as ali:
                    uploads, synth, error = self._run(
                        lambda a, s, j, **f: patches.append(f),
                        engine="qwen-audio-plus",
                        fallback_synthesize_missing=self._hook(calls),
                    )
                self.assertIsNone(error)
                self.assertEqual((len(uploads), synth, calls), (1, [], [["One.", "Two.", "Three."]]))
                ali.assert_not_called()
                self.assertTrue(all(p["engineUsed"] == "qwen" for p in patches))
                self.assertEqual((patches[-1]["status"], patches[-1]["computeSeconds"]), ("ready", 42.5))

    def test_alibaba_synthesis_failure_rebuilds_every_chunk_for_gpu_fallback(self):
        patches, alibaba_targets, concat_inputs, calls = [], [], [], []

        def fake_ali(config, text, target, instruction):
            alibaba_targets.append(target.name)
            _write_wav(target, 0.2)
            if text == "Two.":
                raise cw.at.AlibabaTTSError("Hosted voice unavailable.")

        with self._env(**self._ALIBABA_ENV), mock.patch.object(cw.at, "synthesize", side_effect=fake_ali):
            uploads, synth, error = self._run(
                lambda a, s, j, **f: patches.append(f),
                engine="qwen-audio-plus",
                concat_inputs=concat_inputs,
                fallback_synthesize_missing=self._hook(calls),
            )
        self.assertIsNone(error)
        self.assertEqual((len(uploads), synth, calls), (1, [], [["One.", "Two.", "Three."]]))
        self.assertEqual(len(alibaba_targets), 2)
        expected = [
            hashlib.sha256(json.dumps([text, "qwen", "stoic-calm", "", "v1"]).encode()).hexdigest() + ".wav"
            for text in calls[0]
        ]
        self.assertEqual(concat_inputs, expected)
        self.assertNotIn("failed", [p["status"] for p in patches])
        self.assertEqual((patches[-1]["status"], patches[-1]["engineUsed"]), ("ready", "qwen"))

    def test_job_closed_from_alibaba_synthesis_never_falls_back(self):
        closed = cw.JobClosedError("Closed.")
        patches = []
        fallback = mock.Mock()
        with self._env(**self._ALIBABA_ENV), mock.patch.object(cw.at, "synthesize", side_effect=closed):
            uploads, synth, error = self._run(
                lambda a, s, j, **f: patches.append(f), engine="qwen-audio-plus", fallback_synthesize_missing=fallback,
            )
        self.assertIs(error, closed)
        fallback.assert_not_called()
        self.assertEqual((uploads, synth), ([], []))
        self.assertNotIn("failed", [p["status"] for p in patches])

    def test_engine_used_only_for_worker_engines(self):
        patches: list[dict] = []
        uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f), engine="chatterbox")
        self.assertIsNone(error)
        self.assertNotIn("engineUsed", patches[-1])
        self.assertIn("computeSeconds", patches[-1])

    def _hook(self, calls):
        def synthesize_missing(items, beat):
            calls.append([text for text, _ in items])
            beat(0, 1)
            for _, target in items:
                _write_wav(target, 0.2)
            beat(1, 1)
            return 42.5

        return synthesize_missing

    def test_hook_fills_missing_chunks_and_reports_gpu_seconds(self):
        patches: list[dict] = []
        calls: list[list[str]] = []
        with self._env():
            uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f), chunks=("One.", "Two.", "One."), synthesize_missing=self._hook(calls))
        self.assertIsNone(error)
        self.assertEqual(synth, [])
        self.assertEqual(calls, [["One.", "Two."]])
        self.assertIn("Narrating: 1 of 1 parts ready", [p["currentChapter"] for p in patches])
        self.assertEqual(patches[-1]["status"], "ready")
        self.assertEqual(patches[-1]["computeSeconds"], 42.5)
        self.assertEqual(patches[-1]["engineUsed"], "qwen")
        self.assertEqual(len(uploads), 1)

    def test_fallback_hook_not_used_when_alibaba_succeeds(self):
        calls: list[list[str]] = []

        def fake_ali(config, text, target, instruction):
            _write_wav(Path(target), 0.2)

        with self._env(**self._ALIBABA_ENV), mock.patch.object(cw.at, "synthesize", side_effect=fake_ali) as ali:
            uploads, synth, error = self._run(lambda a, s, j, **f: None, engine="qwen-audio-plus", fallback_synthesize_missing=self._hook(calls))
        self.assertIsNone(error)
        self.assertEqual(calls, [])
        self.assertEqual(ali.call_count, 3)

    def test_keepalive_repeats_progress_during_alignment(self):
        patches: list[dict] = []
        uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f), align_delay=0.3, heartbeat_seconds=0.02)
        self.assertIsNone(error)
        self.assertGreaterEqual([p["status"] for p in patches].count("aligning"), 3)
        self.assertEqual(patches[-1]["status"], "ready")

    def test_keepalive_409_stops_run(self):
        patches: list[dict] = []

        def fake_patch(a, s, j, **f):
            patches.append(f)
            if f["status"] == "aligning" and [p["status"] for p in patches].count("aligning") > 1:
                raise urllib.error.HTTPError("u", 409, "Conflict", {}, None)

        uploads, synth, error = self._run(fake_patch, align_delay=0.3, heartbeat_seconds=0.02)
        self.assertIsInstance(error, cw.JobClosedError)
        self.assertEqual(uploads, [])
        self.assertNotIn("packaging", [p["status"] for p in patches])
        self.assertNotIn("failed", [p["status"] for p in patches])


if __name__ == "__main__":
    unittest.main()
