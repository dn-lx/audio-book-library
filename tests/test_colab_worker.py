import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import scripts.colab_worker as cw
from tests.colab_worker_helpers import RunsWorkerJob, _write_wav


class ColabWorkerTests(RunsWorkerJob, unittest.TestCase):
    def test_process_claimed_job_reports_progress_and_uploads_bundle(self):
        patches: list[dict] = []
        uploads: list[tuple[str, int]] = []

        def fake_patch(api_url, secret, job_id, **fields):
            patches.append({"job_id": job_id, **fields})

        def fake_upload(url, path, content_type="application/zip"):
            uploads.append((url, path.stat().st_size))

        def fake_synth(engine, text, out_wav, sample, preset):
            _write_wav(out_wav, 0.4)

        def fake_align(mp3_path, text):
            return [{"word": "Hello", "start": 0.0, "end": 0.2}, {"word": "world.", "start": 0.2, "end": 0.4}]

        claimed = {
            "job": {
                "id": "job-123",
                "bookId": "local-1",
                "title": "Meditations",
                "author": "Marcus Aurelius",
                "engine": "chatterbox",
                "voicePreset": "stoic-calm",
            },
            "source": {
                "schemaVersion": 1,
                "id": "meditations",
                "title": "Meditations",
                "author": "Marcus Aurelius",
                "sourceType": "github",
                "chapters": [{"id": "chapter-1", "title": "Intro", "text": "Hello world.", "paragraphs": ["Hello world."]}],
            },
            "uploadUrl": "https://storage.example/upload/job-123.zip",
            "resultZipPath": "job-123.zip",
        }

        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            with (
                mock.patch.object(cw, "patch_job", side_effect=fake_patch),
                mock.patch.object(cw, "upload_file", side_effect=fake_upload),
                mock.patch.object(cw.cn, "synthesize", side_effect=fake_synth),
                mock.patch.object(cw.cn, "align_audio_to_text", side_effect=fake_align),
                mock.patch.object(cw.cn, "duration", return_value=0.4),
                mock.patch.object(cw.subprocess, "run") as mock_ffmpeg,
            ):
                def write_fake_mp3(cmd, check=True):
                    Path(cmd[-1]).write_bytes(b"ID3" + b"\x00" * 64)

                mock_ffmpeg.side_effect = write_fake_mp3
                out_zip = cw.process_claimed_job("https://api.example", "secret", claimed, work)
                self.assertTrue(out_zip.exists())

        self.assertEqual(len(uploads), 1)
        self.assertEqual(uploads[0][0], "https://storage.example/upload/job-123.zip")
        statuses = [p["status"] for p in patches]
        self.assertIn("synthesizing", statuses)
        self.assertIn("aligning", statuses)
        self.assertIn("packaging", statuses)
        self.assertEqual(statuses[-1], "ready")
        self.assertEqual(patches[-1]["progressPct"], 100)

    def test_secret_helper(self):
        self.assertTrue(cw.worker_secret_matches("abc", "abc"))
        self.assertFalse(cw.worker_secret_matches("abd", "abc"))
        self.assertFalse(cw.worker_secret_matches(None, "abc"))
        self.assertFalse(cw.worker_secret_matches("", "abc"))
        self.assertFalse(cw.worker_secret_matches("", ""))
        self.assertFalse(cw.worker_secret_matches("abc", ""))
        self.assertFalse(cw.worker_secret_matches("abc", None))

    def test_heartbeat_per_chunk_with_monotonic_progress(self):
        patches: list[dict] = []
        uploads, synth, error = self._run(lambda a, s, j, **f: patches.append(f))
        self.assertIsNone(error)
        beats = [p for p in patches if p["status"] == "synthesizing"]
        self.assertEqual(len(beats), 3)
        self.assertIn("part 2 of 3", beats[1]["currentChapter"])
        self.assertTrue(all(len(p.get("currentChapter", "")) <= 500 for p in patches))
        pcts = [p["progressPct"] for p in patches]
        self.assertEqual(pcts, sorted(pcts))
        self.assertEqual(len(uploads), 1)

    def test_stops_on_409(self):
        patches: list[dict] = []

        def fake_patch(a, s, j, **f):
            patches.append(f)
            if f["status"] == "synthesizing" and len(patches) == 2:
                raise urllib.error.HTTPError("u", 409, "Conflict", {}, None)

        uploads, synth, error = self._run(fake_patch)
        self.assertIsInstance(error, cw.JobClosedError)
        self.assertEqual(len(synth), 1)
        self.assertEqual(uploads, [])
        self.assertNotIn("failed", [p["status"] for p in patches])

    def test_stops_on_409_from_ready_patch(self):
        patches: list[dict] = []

        def fake_patch(a, s, j, **f):
            patches.append(f)
            if f["status"] == "ready":
                raise urllib.error.HTTPError("u", 409, "Conflict", {}, None)

        uploads, synth, error = self._run(fake_patch)
        self.assertIsInstance(error, cw.JobClosedError)
        self.assertEqual(len(uploads), 1)
        self.assertEqual(patches[-1]["status"], "ready")
        self.assertNotIn("failed", [p["status"] for p in patches])

    def test_continues_on_other_heartbeat_error(self):
        patches: list[dict] = []

        def fake_patch(a, s, j, **f):
            patches.append(f)
            if f["status"] == "synthesizing":
                if len(patches) == 1:
                    raise urllib.error.HTTPError("u", 503, "Unavailable", {}, None)
                raise urllib.error.URLError("network down")

        uploads, synth, error = self._run(fake_patch)
        self.assertIsNone(error)
        self.assertEqual(len(synth), 3)
        self.assertEqual(len(uploads), 1)
        self.assertEqual(patches[-1]["status"], "ready")


if __name__ == "__main__":
    unittest.main()
