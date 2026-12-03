import importlib.util
import os
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

MODULE_PATH = Path(__file__).resolve().parents[1] / "workers" / "modal_narrator.py"


class _Chain:
    def __getattr__(self, name):
        return lambda *a, **k: self


class _Function:
    def __init__(self, fn):
        self.fn = fn
        self.spawn = mock.Mock()

    def __call__(self, *a, **k):
        return self.fn(*a, **k)


def _fake_modal():
    modal = types.ModuleType("modal")
    modal.App = lambda name: types.SimpleNamespace(function=lambda **k: _Function)
    modal.Image = types.SimpleNamespace(debian_slim=lambda **k: _Chain())
    modal.Secret = types.SimpleNamespace(from_name=lambda name: name)
    modal.asgi_app = lambda: (lambda fn: fn)
    return modal


class JobClosedError(Exception):
    pass


class AlibabaTTSError(Exception):
    pass


class ModalNarratorTests(unittest.TestCase):
    def setUp(self):
        self.cw = types.ModuleType("colab_worker")
        self.cw.JobClosedError = JobClosedError
        self.cw.process_claimed_job = mock.Mock()
        self.cw.patch_job = mock.Mock()
        self.at = types.ModuleType("alibaba_tts")
        self.at.AlibabaTTSError = AlibabaTTSError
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

    def test_alibaba_failure_spawns_qwen_once(self):
        self.cw.process_claimed_job.side_effect = AlibabaTTSError("down")
        result = self.mn.run_alibaba_job(self.claimed)
        self.assertEqual(result, "fallback:qwen")
        self.mn.run_qwen_job.spawn.assert_called_once_with(self.claimed)
        self.assertTrue(self.cw.process_claimed_job.call_args.kwargs["alibaba_fallback"])
        self.cw.patch_job.assert_not_called()

    def test_job_closed_propagates_without_spawn(self):
        self.cw.process_claimed_job.side_effect = JobClosedError("closed")
        with self.assertRaises(JobClosedError):
            self.mn.run_alibaba_job(self.claimed)
        self.mn.run_qwen_job.spawn.assert_not_called()
        self.cw.patch_job.assert_not_called()

    def test_failing_spawn_marks_job_failed_and_raises(self):
        self.cw.process_claimed_job.side_effect = RuntimeError("boom")
        self.mn.run_qwen_job.spawn.side_effect = RuntimeError("spawn failed")
        with self.assertRaisesRegex(RuntimeError, "spawn failed"):
            self.mn.run_alibaba_job(self.claimed)
        self.mn.run_qwen_job.spawn.assert_called_once_with(self.claimed)
        args, kwargs = self.cw.patch_job.call_args
        self.assertEqual(args, ("https://api.example", "fake-secret", "job-1"))
        self.assertEqual(kwargs, {"status": "failed", "error": "spawn failed"})


if __name__ == "__main__":
    unittest.main()
