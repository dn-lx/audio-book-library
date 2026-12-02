import hashlib
import json
import tempfile
import unittest
import wave
from pathlib import Path
from unittest import mock

import scripts.colab_worker as cw


def _write_wav(path: Path, seconds: float = 0.25, rate: int = 16000) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(b"\x01\x00" * int(seconds * rate))


class ColabWorkerTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
