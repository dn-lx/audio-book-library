"""Shared setup for the Colab worker tests."""

import tempfile
import time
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


class RunsWorkerJob:
    """Runs one fake job through the worker and records what it did."""

    def _run(self, fake_patch, chunks=("One.", "Two.", "Three."), engine="qwen", voice_sample=None, targets=None, align_delay=0.0, engines=None, concat_inputs=None, **options):
        uploads: list[str] = []
        synth_calls: list[str] = []

        def fake_align(mp3_path, text):
            time.sleep(align_delay)
            return [{"word": w, "start": i * 0.2, "end": i * 0.2 + 0.2} for i, w in enumerate(chunks)]

        def fake_synth(engine, text, out_wav, sample, preset):
            synth_calls.append(text)
            if engines is not None:
                engines.append(engine)
            if targets is not None:
                targets.append(Path(out_wav).name)
            _write_wav(out_wav, 0.2)

        claimed = {
            "job": {"id": "job-9", "engine": engine, "voicePreset": "stoic-calm"},
            "source": {
                "schemaVersion": 1,
                "id": "b",
                "title": "B",
                "author": "A",
                "sourceType": "github",
                "chapters": [{"id": "c1", "title": "Intro", "text": " ".join(chunks), "paragraphs": list(chunks)}],
            },
            "uploadUrl": "https://storage.example/u.zip",
            "resultZipPath": "u.zip",
        }

        def write_fake_mp3(cmd, check=True):
            if concat_inputs is not None:
                concat_inputs.extend(Path(cmd[i + 1]).name for i, arg in enumerate(cmd) if arg == "-i")
            Path(cmd[-1]).write_bytes(b"ID3" + b"\x00" * 64)

        with tempfile.TemporaryDirectory() as tmp:
            with (
                mock.patch.object(cw, "patch_job", side_effect=fake_patch),
                mock.patch.object(cw, "upload_file", side_effect=lambda url, path, ct="application/zip": uploads.append(url)),
                mock.patch.object(cw.cn, "chunk_text_for_tts", return_value=list(chunks)),
                mock.patch.object(cw.cn, "synthesize", side_effect=fake_synth),
                mock.patch.object(cw.cn, "align_audio_to_text", side_effect=fake_align),
                mock.patch.object(cw.cn, "duration", return_value=0.6),
                mock.patch.object(cw.subprocess, "run", side_effect=write_fake_mp3),
            ):
                try:
                    cw.process_claimed_job("https://api.example", "secret", claimed, Path(tmp), voice_sample, **options)
                    error = None
                except Exception as exc:  # noqa: BLE001
                    error = exc
        return uploads, synth_calls, error
