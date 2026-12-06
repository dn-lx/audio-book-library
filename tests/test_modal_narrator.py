import importlib.util
import os
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest import mock

MODULE_PATH = Path(__file__).resolve().parents[1] / "workers" / "modal_narrator.py"


class _Chain:
    def __getattr__(self, name):
        return lambda *a, **k: self


class _Function:
    def __init__(self, fn, **options):
        self.fn = fn
        self.options = options
        self.spawn = mock.Mock()

    def __call__(self, *a, **k):
        return self.fn(*a, **k)


def _fake_modal():
    modal = types.ModuleType("modal")
    modal.App = lambda name: types.SimpleNamespace(function=lambda **k: (lambda fn: _Function(fn, **k)))
    modal.Image = types.SimpleNamespace(debian_slim=lambda **k: _Chain())
    modal.Secret = types.SimpleNamespace(from_name=lambda name: name)
    modal.asgi_app = lambda: (lambda fn: fn)
    return modal


class JobClosedError(Exception):
    pass


class AlibabaTTSError(Exception):
    pass


class AlibabaConfigError(AlibabaTTSError):
    pass


class _Call:
    def __init__(self, result=None, delay=0.0, error=None):
        self.result, self.delay, self.error = result, delay, error
        self.cancel = mock.Mock()

    def get(self):
        time.sleep(self.delay)
        if self.error:
            raise self.error
        return self.result


class ModalNarratorTests(unittest.TestCase):
    def setUp(self):
        self.cw = types.ModuleType("colab_worker")
        self.cw.JobClosedError = JobClosedError
        self.cw.process_claimed_job = mock.Mock()
        self.cw.patch_job = mock.Mock()
        self.at = types.ModuleType("alibaba_tts")
        self.at.AlibabaTTSError = AlibabaTTSError
        self.at.AlibabaConfigError = AlibabaConfigError
        self.at.load_config = mock.Mock(return_value={"model": "m", "voice": "v"})
        cn = types.ModuleType("colab_narrator")
        cn.clear_model_cache = mock.Mock()
        fakes = {"modal": _fake_modal(), "colab_worker": self.cw, "alibaba_tts": self.at, "colab_narrator": cn}
        patcher = mock.patch.dict(sys.modules, fakes)
        patcher.start()
        self.addCleanup(patcher.stop)
        saved_path = list(sys.path)
        self.addCleanup(lambda: sys.path.__setitem__(slice(None), saved_path))
        env = mock.patch.dict(os.environ, {"PAGECHIME_API_URL": "https://api.example", "NARRATION_WORKER_SECRET": "fake-secret"})
        env.start()
        self.addCleanup(env.stop)
        spec = importlib.util.spec_from_file_location("modal_narrator_under_test", MODULE_PATH)
        self.mn = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.mn)
        self.claimed = {"job": {"id": "job-1"}}

    def test_coordinator_propagates_worker_errors_without_dispatching_a_second_job(self):
        for error in (AlibabaTTSError("down"), JobClosedError("closed")):
            self.cw.process_claimed_job.side_effect = error
            with self.assertRaises(type(error)):
                self.mn.run_alibaba_job(self.claimed)
        self.mn.run_qwen_job.spawn.assert_not_called()

    # Routing by the claimed engine.
    def _dispatch(self, engine):
        claimed = {"job": {"id": "job-1", "engine": engine}}
        routed = self.mn._dispatch(claimed)
        self.assertEqual(claimed["job"]["engine"], engine)  # never overridden
        return routed

    def test_qwen_job_never_uses_alibaba(self):
        self.assertEqual(self._dispatch("qwen"), "qwen")
        self.mn.run_qwen_job.spawn.assert_called_once()
        self.mn.run_alibaba_job.spawn.assert_not_called()

    def test_audio_plus_job_uses_alibaba_when_configured(self):
        self.assertEqual(self._dispatch("qwen-audio-plus"), "qwen-audio-plus")
        self.mn.run_alibaba_job.spawn.assert_called_once()
        self.mn.run_qwen_job.spawn.assert_not_called()

    def test_audio_plus_job_never_rerouted_without_valid_config(self):
        for config in ({"return_value": None}, {"side_effect": AlibabaConfigError("partial")}):
            self.at.load_config = mock.Mock(**config)
            self.mn.run_alibaba_job.spawn.reset_mock()
            self.assertEqual(self._dispatch("qwen-audio-plus"), "qwen-audio-plus")
            self.mn.run_alibaba_job.spawn.assert_called_once()
            self.mn.run_qwen_job.spawn.assert_not_called()

    def test_unknown_engine_marks_job_failed(self):
        self.assertEqual(self._dispatch("kokoro"), "failed")
        self.mn.run_qwen_job.spawn.assert_not_called()
        self.mn.run_alibaba_job.spawn.assert_not_called()
        kwargs = self.cw.patch_job.call_args.kwargs
        self.assertEqual(kwargs["status"], "failed")
        self.assertNotIn("kokoro", kwargs["error"])

    def test_qwen_run_uses_gpu_hook_and_never_alibaba(self):
        self.mn.run_qwen_job({"job": {"id": "job-1", "engine": "qwen-audio-plus"}})
        kwargs = self.cw.process_claimed_job.call_args.kwargs
        self.assertFalse(kwargs["allow_alibaba"])
        self.assertTrue(callable(kwargs["synthesize_missing"]))
        self.assertIsNone(kwargs["fallback_synthesize_missing"])
        self.assertEqual(kwargs["heartbeat_seconds"], self.mn.HEARTBEAT_SECONDS)

    def test_only_alibaba_run_gets_alibaba_secret(self):
        self.assertEqual(self.mn.run_alibaba_job.options["secrets"], ["pagechime-narrator", "pagechime-alibaba"])
        for fn in (self.mn.run_qwen_job, self.mn.trigger, self.mn.qwen_speech):
            self.assertNotIn("pagechime-alibaba", fn.options.get("secrets", []))

    def test_alibaba_run_passes_the_gpu_fallback_hook_for_the_selected_voice(self):
        claimed = {"job": {"id": "job-1", "engine": "qwen-audio-plus", "voicePreset": "british-editorial"}}
        with mock.patch.object(self.mn, "_qwen_synthesizer") as synthesizer:
            self.mn.run_alibaba_job(claimed)
        synthesizer.assert_called_once_with("british-editorial")
        kwargs = self.cw.process_claimed_job.call_args.kwargs
        self.assertTrue(kwargs["allow_alibaba"])
        self.assertIsNone(kwargs["synthesize_missing"])
        self.assertIs(kwargs["fallback_synthesize_missing"], synthesizer.return_value)
        self.assertEqual(self.mn.run_alibaba_job.options["max_containers"], 50)
        self.assertEqual(self.mn.run_alibaba_job.options["timeout"], 3600)

    # Parts on the GPU.
    def test_group_parts(self):
        self.assertEqual(self.mn.group_parts(["a" * 2000] * 5), [[0, 1], [2, 3], [4]])
        self.assertEqual(self.mn.group_parts(["a" * 6000, "b"]), [[0], [1]])
        self.assertEqual(self.mn.group_parts([]), [])

    def _items(self, tmp, count):
        return [(f"Text {i}. " + "x" * 2400, Path(tmp) / f"{i}.partial.wav") for i in range(count)]

    def test_one_reference_per_job_passed_to_every_part(self):
        def spawn(texts, reference, preset):
            if reference is None:
                return _Call({"reference": b"REF", "seconds": 1.5})
            return _Call({"wavs": [f"wav:{t[:6]}".encode() for t in texts], "seconds": 10.0})

        self.mn.qwen_speech.spawn.side_effect = spawn
        beat = mock.Mock()
        with tempfile.TemporaryDirectory() as tmp:
            items = self._items(tmp, 5)
            seconds = self.mn._qwen_synthesizer("stoic-calm")(items, beat)
            self.assertEqual([p.read_bytes() for _, p in items], [f"wav:Text {i}".encode() for i in range(5)])
        calls = self.mn.qwen_speech.spawn.call_args_list
        self.assertEqual([c.args[1] for c in calls], [None, b"REF", b"REF", b"REF"])
        self.assertEqual([len(c.args[0]) for c in calls], [0, 2, 2, 1])
        self.assertTrue(all(c.args[2] == "stoic-calm" for c in calls))
        self.assertEqual(seconds, 31.5)
        beat.assert_called_with(3, 3)

    def test_heartbeat_while_waiting_on_parts(self):
        self.mn.HEARTBEAT_SECONDS = 0.02
        self.mn.qwen_speech.spawn.side_effect = lambda texts, ref, preset: _Call({"reference": b"R", "seconds": 0} if ref is None else {"wavs": [b"w"] * len(texts), "seconds": 0}, delay=0 if ref is None else 0.3)
        beat = mock.Mock()
        with tempfile.TemporaryDirectory() as tmp:
            self.mn._qwen_synthesizer("stoic-calm")(self._items(tmp, 2), beat)
        self.assertGreaterEqual([c.args for c in beat.call_args_list].count((0, 1)), 4)

    def test_closed_job_before_parts_launches_nothing(self):
        beat = mock.Mock(side_effect=JobClosedError("closed"))
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(JobClosedError):
            self.mn._qwen_synthesizer("stoic-calm")(self._items(tmp, 3), beat)
        self.mn.qwen_speech.spawn.assert_not_called()

    def test_closed_job_while_waiting_cancels_parts(self):
        self.mn.HEARTBEAT_SECONDS = 0.02
        spawned = []

        def spawn(texts, ref, preset):
            spawned.append(_Call({"reference": b"R", "seconds": 0} if ref is None else {"wavs": [b"w"] * len(texts), "seconds": 0}, delay=0 if ref is None else 0.3))
            return spawned[-1]

        def close_once_parts_run(done, total):
            if len(spawned) > 1:
                raise JobClosedError("closed")

        self.mn.qwen_speech.spawn.side_effect = spawn
        beat = mock.Mock(side_effect=close_once_parts_run)
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(JobClosedError):
            self.mn._qwen_synthesizer("stoic-calm")(self._items(tmp, 3), beat)
        self.assertEqual(len(spawned), 3)
        for call in spawned[1:]:
            call.cancel.assert_called_once()

    def test_failed_part_cancels_others_and_raises(self):
        self.mn.qwen_speech.spawn.side_effect = lambda texts, ref, preset: _Call({"reference": b"R", "seconds": 0}) if ref is None else _Call(error=RuntimeError("gpu down"))
        with tempfile.TemporaryDirectory() as tmp, self.assertRaisesRegex(RuntimeError, "gpu down"):
            self.mn._qwen_synthesizer("stoic-calm")(self._items(tmp, 2), mock.Mock())

    def test_failed_part_spawn_cancels_spawned_calls_and_raises(self):
        spawned = []

        def spawn(texts, ref, preset):
            if len(spawned) == 3:  # the reference call and two parts are already running
                raise RuntimeError("spawn failed")
            spawned.append(_Call({"reference": b"R", "seconds": 0}))
            return spawned[-1]

        self.mn.qwen_speech.spawn.side_effect = spawn
        with tempfile.TemporaryDirectory() as tmp, self.assertRaisesRegex(RuntimeError, "spawn failed"):
            self.mn._qwen_synthesizer("stoic-calm")(self._items(tmp, 5), mock.Mock())
        spawned[0].cancel.assert_not_called()  # the reference call had already finished
        for call in spawned[1:]:
            call.cancel.assert_called_once()

    # The GPU function itself.
    def _stub_speech(self, synthesize):
        sys.modules["colab_narrator"].synthesize = mock.Mock(side_effect=synthesize)
        sf = types.ModuleType("soundfile")
        sf.read = lambda path: (Path(path).read_bytes(), 24000)
        sf.write = lambda path, data, rate, subtype: Path(path).write_bytes(f"{subtype}:{rate}:".encode() + data)
        sys.modules["soundfile"] = sf  # removed again by the sys.modules patch in setUp
        return sys.modules["colab_narrator"].synthesize

    def test_qwen_speech_designs_the_voice_once(self):
        def synthesize(engine, text, out, sample, preset, work_dir):
            (work_dir / f"qwen-ref-{preset}.wav").write_bytes(b"REF")

        synthesize = self._stub_speech(synthesize)
        result = self.mn.qwen_speech([], None, "stoic-calm")
        self.assertEqual(set(result), {"reference", "seconds"})
        self.assertEqual(result["reference"], b"REF")
        self.assertGreaterEqual(result["seconds"], 0)
        synthesize.assert_called_once()
        self.assertIsNone(synthesize.call_args.args[3])

    def test_qwen_speech_clones_the_reference_for_every_text(self):
        samples = []

        def synthesize(engine, text, out, sample, preset):
            samples.append(sample.read_bytes())
            out.write_bytes(text.encode())

        synthesize = self._stub_speech(synthesize)
        result = self.mn.qwen_speech(["one", "two", "three"], b"REF", "stoic-calm")
        self.assertEqual(result["wavs"], [b"PCM_16:24000:one", b"PCM_16:24000:two", b"PCM_16:24000:three"])
        self.assertGreaterEqual(result["seconds"], 0)
        self.assertEqual(samples, [b"REF"] * 3)
        self.assertEqual([c.args[1] for c in synthesize.call_args_list], ["one", "two", "three"])


if __name__ == "__main__":
    unittest.main()
