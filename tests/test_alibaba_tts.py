import http.client
import io
import json
import struct
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

import scripts.alibaba_tts as at

KEY = "sk-fake-test-key-000"
BASE = "https://fake-workspace.ap-southeast-1.maas.aliyuncs.com"
AUDIO_URL = "http://fake-bucket.oss-ap-southeast-1.aliyuncs.com/audio/fake.wav?Signature=fake"


def _wav_bytes() -> bytes:
    data = b"\x00\x00" * 100
    fmt = struct.pack("<HHIIHH", 1, 1, 24000, 48000, 2, 16)
    return b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVE" + b"fmt " + struct.pack("<I", 16) + fmt + b"data" + struct.pack("<I", len(data)) + data


class _Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


def _http_error(url, code, body=None):
    fp = io.BytesIO(json.dumps(body).encode()) if body is not None else None
    return urllib.error.HTTPError(url, code, "err", {}, fp)


def _config():
    return at.load_config({"DASHSCOPE_API_KEY": KEY, "ALIBABA_TTS_BASE_URL": BASE})


class AlibabaConfigTests(unittest.TestCase):
    def test_absent_returns_none(self):
        self.assertIsNone(at.load_config({}))

    def test_full_config_and_default_voice(self):
        cfg = _config()
        self.assertEqual(cfg["voice"], "longanhuan_v3.1")
        self.assertEqual(cfg["model"], "qwen-audio-3.1-tts-plus")
        cfg2 = at.load_config({"DASHSCOPE_API_KEY": KEY, "ALIBABA_TTS_BASE_URL": BASE + "/", "ALIBABA_TTS_VOICE": "fakevoice"})
        self.assertEqual(cfg2["voice"], "fakevoice")

    def test_partial_config_rejected_without_values(self):
        for env in ({"DASHSCOPE_API_KEY": KEY}, {"ALIBABA_TTS_BASE_URL": BASE}):
            with self.assertRaises(at.AlibabaConfigError) as ctx:
                at.load_config(env)
            self.assertNotIn(KEY, str(ctx.exception))
            self.assertNotIn("fake-workspace", str(ctx.exception))

    def test_bad_base_urls_rejected(self):
        for base in (
            "http://fake-workspace.aliyuncs.com",
            "https://evil.example.com",
            "https://user:pw@fake.aliyuncs.com",
            "https://fake.aliyuncs.com/path",
            "https://fake.aliyuncs.com/?q=1",
            "https://aliyuncs.com.evil.com",
        ):
            with self.assertRaises(at.AlibabaConfigError) as ctx:
                at.load_config({"DASHSCOPE_API_KEY": KEY, "ALIBABA_TTS_BASE_URL": base})
            self.assertNotIn(base, str(ctx.exception))
            self.assertNotIn(KEY, str(ctx.exception))


class AlibabaSynthesizeTests(unittest.TestCase):
    def setUp(self):
        self.requests: list[urllib.request.Request] = []
        self.sleeps: list[float] = []
        p = mock.patch.object(at, "_sleep", side_effect=self.sleeps.append)
        p.start()
        self.addCleanup(p.stop)

    def _run(self, responses):
        queue = list(responses)

        def fake_open(req, timeout):
            self.assertLessEqual(timeout, 60)
            self.requests.append(req)
            item = queue.pop(0)
            if isinstance(item, Exception):
                raise item
            return _Resp(item)

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(at, "_open", side_effect=fake_open):
            target = Path(tmp) / "out.wav"
            at.synthesize(_config(), "Hello world.", target, "Calm narration.")
            return target.read_bytes()

    def _ok(self, url=AUDIO_URL):
        return json.dumps({"output": {"audio": {"url": url}}}).encode()

    def test_request_and_download(self):
        audio = self._run([self._ok(), _wav_bytes()])
        self.assertEqual(audio[:4], b"RIFF")
        post, get = self.requests
        self.assertEqual(post.full_url, BASE + "/api/v1/services/audio/tts/SpeechSynthesizer")
        self.assertEqual(post.get_method(), "POST")
        self.assertEqual(post.get_header("Authorization"), f"Bearer {KEY}")
        self.assertEqual(post.get_header("Content-type"), "application/json")
        body = json.loads(post.data)
        self.assertEqual(body["model"], "qwen-audio-3.1-tts-plus")
        self.assertEqual(
            body["input"],
            {
                "text": "Hello world.",
                "voice": "longanhuan_v3.1",
                "format": "wav",
                "sample_rate": 24000,
                "language_hints": ["en"],
                "instruction": "Calm narration.",
            },
        )
        self.assertIsNone(get.get_header("Authorization"))
        self.assertTrue(get.full_url.startswith("https://fake-bucket.oss-ap-southeast-1.aliyuncs.com/"))

    def test_foreign_download_host_rejected(self):
        with self.assertRaises(at.AlibabaTTSError) as ctx:
            self._run([self._ok("https://evil.example.com/a.wav")])
        self.assertEqual(len(self.requests), 1)
        self.assertNotIn("evil.example.com", str(ctx.exception))

    def test_non_wav_rejected(self):
        with self.assertRaises(at.AlibabaTTSError):
            self._run([self._ok(), b"<html>nope</html>"])

    def test_redirect_refused(self):
        handler = at._NoRedirect()
        req = urllib.request.Request(BASE + "/x", headers={"Authorization": f"Bearer {KEY}"})
        with self.assertRaises(urllib.error.HTTPError):
            handler.redirect_request(req, None, 302, "Found", {}, "https://evil.example.com/")
        self.assertFalse(any(isinstance(h, urllib.request.HTTPRedirectHandler) and not isinstance(h, at._NoRedirect) for h in at._opener.handlers))

    def test_retry_on_429_then_success(self):
        url = BASE + "/api/v1/services/audio/tts/SpeechSynthesizer"
        audio = self._run([_http_error(url, 429, {"code": "Throttling"}), self._ok(), _wav_bytes()])
        self.assertEqual(audio[:4], b"RIFF")
        self.assertEqual(len(self.sleeps), 1)
        self.assertLess(sum(at.RETRY_DELAYS), 60)
        self.assertLessEqual(at.MAX_ATTEMPTS, 4)

    def test_gives_up_after_max_attempts(self):
        url = BASE + "/api/v1/services/audio/tts/SpeechSynthesizer"
        with self.assertRaises(at.AlibabaTTSError) as ctx:
            self._run([_http_error(url, 503, None)] * 4)
        self.assertEqual(len(self.requests), 4)
        self.assertIn("503", str(ctx.exception))

    def test_no_retry_on_401_and_safe_error(self):
        url = BASE + "/api/v1/services/audio/tts/SpeechSynthesizer"
        err = _http_error(url, 401, {"code": "InvalidApiKey<script>", "message": f"bad key {KEY} at {BASE}"})
        with self.assertRaises(at.AlibabaTTSError) as ctx:
            self._run([err])
        self.assertEqual(len(self.requests), 1)
        self.assertEqual(self.sleeps, [])
        text = str(ctx.exception)
        self.assertIn("401", text)
        self.assertIn("InvalidApiKeyscript", text)
        for secret in (KEY, BASE, "fake-workspace", "bad key"):
            self.assertNotIn(secret, text)
        self.assertIsNone(ctx.exception.__cause__)

    def test_network_error_text_is_safe(self):
        with self.assertRaises(at.AlibabaTTSError) as ctx:
            self._run([urllib.error.URLError(f"cannot reach {BASE}")] * 4)
        self.assertNotIn("fake-workspace", str(ctx.exception))

    def test_oversized_download_rejected(self):
        with mock.patch.object(at, "MAX_AUDIO_BYTES", 16), self.assertRaises(at.AlibabaTTSError) as ctx:
            self._run([self._ok(), _wav_bytes()])
        self.assertIn("too large", str(ctx.exception))
        self.assertEqual(len(self.requests), 2)

    def test_incomplete_read_retried_with_safe_message(self):
        for responses, what, count in (
            ([http.client.IncompleteRead(b"partial-secret")] * 4, "request", 4),
            ([self._ok(), http.client.IncompleteRead(b"partial-secret")] * 4, "download", 8),
        ):
            self.requests.clear()
            self.sleeps.clear()
            with self.assertRaises(at.AlibabaTTSError) as ctx:
                self._run(responses)
            self.assertEqual(str(ctx.exception), f"Alibaba speech {what} failed (network error).")
            self.assertEqual(len(self.requests), count)
            self.assertEqual(len(self.sleeps), 3)


if __name__ == "__main__":
    unittest.main()
