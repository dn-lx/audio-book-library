"""Automated PageChime narration worker (supports Colab Pro polling and Modal one-shot)."""
import argparse
import hashlib
import hmac
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import alibaba_tts as at  # noqa: E402
import colab_narrator as cn  # noqa: E402

ALIBABA_UNAVAILABLE = "Audio narration is temporarily unavailable. Your book is saved — please try again shortly."


def _humanize_preset(preset: str, has_sample: bool) -> str:
    return "Custom Voice" if has_sample else " ".join(word.capitalize() for word in preset.split("-"))


def api_request(url: str, method: str, secret: str, payload: dict | None = None, timeout: int = 30) -> dict:
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Authorization": f"Bearer {secret}", "User-Agent": "pagechime-worker/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw.strip() else {}


def upload_file(upload_url: str, path: Path, content_type: str = "application/zip") -> None:
    data = path.read_bytes()
    req = urllib.request.Request(
        upload_url,
        data=data,
        headers={"Content-Type": content_type, "Content-Length": str(len(data))},
        method="PUT",
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        if resp.status not in (200, 201, 204):
            raise RuntimeError(f"Upload failed with HTTP {resp.status}")


def patch_job(api_url: str, secret: str, job_id: str, **fields) -> None:
    api_request(f"{api_url.rstrip('/')}/worker/jobs/{job_id}", "PATCH", secret, fields)


class JobClosedError(RuntimeError):
    """The backend reports the job is no longer active (HTTP 409); stop immediately."""


def worker_secret_matches(provided: str | None, configured: str | None) -> bool:
    """Constant-time check of the X-Worker-Secret header; empty/unset secrets never match."""
    if not provided or not configured:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), configured.encode("utf-8"))


def process_claimed_job(
    api_url: str,
    secret: str,
    claimed: dict,
    work_dir: Path,
    voice_sample: Path | None = None,
    allow_alibaba: bool = True,
    synthesize_missing=None,
    heartbeat_seconds: float | None = None,
    fallback_synthesize_missing=None,
) -> Path:
    """Narrate one claimed job. A `qwen-audio-plus` job tries Alibaba first and uses the
    optional fallback_synthesize_missing hook if Alibaba is unavailable or synthesis fails.
    synthesize_missing(items, beat) -> seconds: optional hook for Qwen runs without a voice sample.
    The fallback hook has the same contract.
    It receives every uncached chunk as (text, target_wav), must write a 16-bit PCM WAV to each
    target, should call beat(done, total) while waiting, and returns the compute seconds used.
    heartbeat_seconds: when set, a background thread repeats the latest progress update at that
    interval so long alignment/upload steps keep the job alive."""
    started = time.monotonic()
    job = claimed["job"]
    job_id = job["id"]
    source = claimed["source"]
    upload_url = claimed["uploadUrl"]
    result_zip_path = claimed["resultZipPath"]
    engine = job.get("engine") or "qwen"
    preset = job.get("voicePreset") or "stoic-calm"

    job_dir = work_dir / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    chapters = source["chapters"]
    total = len(chapters)
    audios = []
    sample_hash = hashlib.sha256(voice_sample.read_bytes()).hexdigest() if voice_sample else ""
    last_pct = 0
    used: dict = {}
    latest: dict = {}
    lock = threading.Lock()
    stop = threading.Event()
    closed = threading.Event()

    def report(status: str, pct: int, label: str, heartbeat: bool = False) -> None:
        nonlocal last_pct
        if closed.is_set():
            raise JobClosedError("This job is no longer active.")
        last_pct = max(last_pct, int(pct))
        fields = {"status": status, "progressPct": last_pct, "currentChapter": label[:500], **used}
        try:
            with lock:
                latest.clear()
                latest.update(fields)
                patch_job(api_url, secret, job_id, **fields)
        except urllib.error.HTTPError as exc:
            if exc.code == 409:
                raise JobClosedError("This job is no longer active.") from exc
            if not heartbeat:
                raise
        except JobClosedError:
            raise
        except Exception:
            if not heartbeat:
                raise

    def keepalive() -> None:
        while not stop.wait(heartbeat_seconds):
            with lock:
                if stop.is_set() or not latest:
                    continue
                try:
                    patch_job(api_url, secret, job_id, **latest)
                except urllib.error.HTTPError as exc:
                    if exc.code == 409:
                        closed.set()
                        return
                except Exception:
                    pass

    def beat(done: int, parts: int) -> None:
        report("synthesizing", max(5, min(88, int(done / max(1, parts) * 88))), f"Narrating: {done} of {parts} parts ready", heartbeat=True)

    def chunk_plan(speech_engine: str, alibaba: dict | None = None) -> list:
        def chunk_wav(chunk: str) -> Path:
            key_parts = [chunk, speech_engine, preset, sample_hash, "v1"]
            if alibaba is not None:
                key_parts += ["alibaba", alibaba["model"], alibaba["voice"]]
            return job_dir / f"{hashlib.sha256(json.dumps(key_parts, ensure_ascii=False).encode()).hexdigest()}.wav"

        return [
            (chapter, [(chunk, chunk_wav(chunk)) for chunk in cn.chunk_text_for_tts(chapter["text"])])
            for chapter in chapters
        ]

    def cached(wav: Path) -> bool:
        digest = wav.with_suffix(".sha256")
        return wav.exists() and digest.exists() and hashlib.sha256(wav.read_bytes()).hexdigest() == digest.read_text().strip()

    def store(wav: Path) -> None:
        tmp = wav.with_suffix(".partial.wav")
        with wave.open(str(tmp), "rb") as f:
            if not f.getnframes():
                raise ValueError("Empty generated audio")
        tmp.replace(wav)
        wav.with_suffix(".sha256").write_text(hashlib.sha256(wav.read_bytes()).hexdigest())

    def synthesize_chapter(index: int, chapter: dict, items: list, synthesize) -> None:
        for part, (chunk, wav) in enumerate(items, 1):
            done = (index - 1) + (part - 1) / max(1, len(items))
            report(
                "synthesizing",
                max(5, min(88, int(done / max(1, total) * 88))),
                f"Chapter {index} of {total}: {chapter['title']} (part {part} of {len(items)})",
                heartbeat=True,
            )
            if not cached(wav):
                synthesize(chunk, wav.with_suffix(".partial.wav"))
                store(wav)

    def synthesize_batch(plan: list, hook) -> float:
        missing = {wav: chunk for _, items in plan for chunk, wav in items if not cached(wav)}
        if not missing:
            return 0.0
        seconds = float(hook([(chunk, wav.with_suffix(".partial.wav")) for wav, chunk in missing.items()], beat))
        for wav in missing:
            store(wav)
        return seconds

    if heartbeat_seconds:
        threading.Thread(target=keepalive, daemon=True).start()
    try:
        if engine in ("qwen", "qwen-audio-plus"):
            used["engineUsed"] = engine
        compute_seconds = None
        synthesize_locally = False
        if engine == "qwen-audio-plus":
            try:
                try:
                    alibaba = at.load_config() if allow_alibaba and voice_sample is None else None
                except at.AlibabaConfigError as exc:
                    raise at.AlibabaConfigError(ALIBABA_UNAVAILABLE) from exc
                if alibaba is None:
                    raise at.AlibabaConfigError(ALIBABA_UNAVAILABLE)
                plan = chunk_plan(engine, alibaba)
                description = cn.VOICE_PRESETS.get(preset, cn.VOICE_PRESETS["stoic-calm"])["description"]
                # Complete hosted synthesis before concatenating any chapter so a fallback
                # uses Qwen for the entire recording.
                for index, (chapter, items) in enumerate(plan, 1):
                    synthesize_chapter(index, chapter, items, lambda chunk, wav: at.synthesize(alibaba, chunk, wav, description))
            except JobClosedError:
                raise
            except Exception:
                if closed.is_set():
                    raise JobClosedError("This job is no longer active.")
                if fallback_synthesize_missing is None:
                    raise
                used["engineUsed"] = "qwen"
                plan = chunk_plan("qwen")
                compute_seconds = synthesize_batch(plan, fallback_synthesize_missing)
        else:
            plan = chunk_plan(engine)
            if synthesize_missing is not None and voice_sample is None:
                compute_seconds = synthesize_batch(plan, synthesize_missing)
            else:
                synthesize_locally = True

        for index, (chapter, items) in enumerate(plan, 1):
            if synthesize_locally:
                synthesize_chapter(index, chapter, items, lambda chunk, wav: cn.synthesize(engine, chunk, wav, voice_sample, preset))
            paths = [wav for _, wav in items]
            if not paths:
                raise ValueError(f"Empty chapter: {chapter['title']}")
            mp3 = job_dir / f"chapter-{index:02d}.mp3"
            cmd = ["ffmpeg", "-y", "-v", "error"]
            for p in paths:
                cmd += ["-i", str(p)]
            cmd += [
                "-filter_complex",
                "".join(f"[{i}:a]" for i in range(len(paths))) + f"concat=n={len(paths)}:v=0:a=1,loudnorm=I=-18:TP=-2:LRA=7[out]",
                "-map",
                "[out]",
                "-ac",
                "1",
                "-ar",
                "24000",
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "96k",
                str(mp3),
            ]
            subprocess.run(cmd, check=True)
            length = cn.duration(mp3)
            report(
                "aligning",
                min(92, max(10, int(((index - 0.3) / max(1, total)) * 90))),
                f"Aligning words ({index}/{total})",
            )
            words = cn.align_audio_to_text(mp3, chapter["text"])
            audios.append({"path": mp3, "duration": length, "aligned_words": words})

        report("packaging", 95, "Packaging bundle")
        zip_path = job_dir / f"{job_id}.zip"
        voice_label = _humanize_preset(preset, voice_sample is not None)
        cn.build_audio_book_bundle(source, audios, zip_path, voice_label)
        upload_file(upload_url, zip_path)
        stop.set()
        try:
            with lock:
                if closed.is_set():
                    raise JobClosedError("This job is no longer active.")
                patch_job(
                    api_url,
                    secret,
                    job_id,
                    status="ready",
                    progressPct=100,
                    currentChapter="Ready",
                    resultZipPath=result_zip_path,
                    computeSeconds=round(compute_seconds if compute_seconds is not None else time.monotonic() - started, 1),
                    **used,
                )
        except urllib.error.HTTPError as exc:
            if exc.code == 409:
                raise JobClosedError("This job is no longer active.") from exc
            raise
        return zip_path
    except JobClosedError:
        raise
    except Exception as exc:
        try:
            patch_job(api_url, secret, job_id, status="failed", error=str(exc)[:400])
        except Exception:
            pass
        raise
    finally:
        stop.set()


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--api-url", default=os.environ.get("PAGECHIME_API_URL", "https://wbqnctrvxohxwiaignhg.supabase.co/functions/v1/book-reader-api"))
    p.add_argument("--worker-secret", default=os.environ.get("NARRATION_WORKER_SECRET", ""))
    p.add_argument("--worker-kind", choices=("colab", "modal"), default="colab")
    p.add_argument("--work-dir", type=Path, default=Path(tempfile.gettempdir()) / "pagechime-worker")
    p.add_argument("--voice-sample", type=Path)
    p.add_argument("--once", action="store_true")
    p.add_argument("--poll-seconds", type=int, default=10)
    args = p.parse_args(argv)

    if not args.worker_secret:
        p.error("--worker-secret or NARRATION_WORKER_SECRET is required")

    while True:
        claimed = api_request(
            f"{args.api_url.rstrip('/')}/worker/claim",
            "POST",
            args.worker_secret,
            {"workerKind": args.worker_kind},
        )
        if claimed.get("job"):
            job_id = claimed["job"]["id"]
            print(f"[{args.worker_kind}] Claimed job {job_id}: {claimed['job'].get('title')}", flush=True)
            out = process_claimed_job(args.api_url, args.worker_secret, claimed, args.work_dir, args.voice_sample)
            print(f"[{args.worker_kind}] Completed job {job_id} -> {out}", flush=True)
        elif args.once:
            print(f"[{args.worker_kind}] No queued jobs.", flush=True)
            return 0
        else:
            time.sleep(max(3, args.poll_seconds))
        if args.once:
            return 0


if __name__ == "__main__":
    raise SystemExit(main())
