"""Modal Serverless worker for automated PageChime narration & word alignment.

The `trigger` endpoint requires the `X-Worker-Secret` header to match
NARRATION_WORKER_SECRET, claims one queued job and routes it by the engine the user chose:
- `qwen`: the CPU coordinator `run_qwen_job` (never Alibaba).
- `qwen-audio-plus`: the CPU `run_alibaba_job`, which sends the book text to Alibaba Cloud's
  hosted `qwen-audio-3.1-tts-plus` model (needs DASHSCOPE_API_KEY and ALIBABA_TTS_BASE_URL in the
  `pagechime-narrator` secret; ALIBABA_TTS_VOICE is optional). A missing, partial or invalid
  config uses Qwen instead. If that run fails (other than the job closing), the same job is
  handed once to `run_qwen_job`, which redoes the whole book and never uses Alibaba.
- any other engine: the job is marked failed.

`run_qwen_job` claims nothing itself: it concatenates, aligns, packages and uploads on CPU and
fans speech out to the GPU function `qwen_speech`. It first creates the job's VoiceDesign
reference clip once, then sends that clip to every part (~5,000 characters each, run in
parallel) so all parts clone the same voice. The coordinator heartbeats while waiting and stops
(cancelling GPU calls) if the backend reports the job closed (HTTP 409).
FastAPI is imported only inside the web function (it exists only in the web image).
"""
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import os
from pathlib import Path
import sys
import tempfile
import time

import modal

PART_CHARS = 5000
HEARTBEAT_SECONDS = 60
WORKER_ENGINES = ("qwen", "qwen-audio-plus")
UNAVAILABLE_VOICE = "This voice is not available. Choose another voice. Your book is saved."

app = modal.App("pagechime-narrator")

web_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("fastapi[standard]")
    .add_local_dir("scripts", remote_path="/root/scripts")
)

qwen_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "sox", "libsox-fmt-all")
    .pip_install(
        "torch",
        "torchaudio",
        "qwen-tts==0.1.1",
        "soundfile>=0.12,<1",
        "faster-whisper==1.2.1",
    )
    .add_local_dir("scripts", remote_path="/root/scripts")
)

# CPU runs (Alibaba and the Qwen coordinator): ffmpeg + faster-whisper, no torch.
cpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("faster-whisper==1.2.1")
    .add_local_dir("scripts", remote_path="/root/scripts")
)


def group_parts(texts: list[str], limit: int = PART_CHARS) -> list[list[int]]:
    """Group consecutive chunk indexes into parts of about `limit` characters (at least one chunk each)."""
    parts: list[list[int]] = []
    size = 0
    for index, text in enumerate(texts):
        if parts and size + len(text) <= limit:
            parts[-1].append(index)
            size += len(text)
        else:
            parts.append([index])
            size = len(text)
    return parts


def _cancel(calls: list) -> None:
    """Best-effort cancel: one failing cancel never hides the original error or skips the rest."""
    for call in calls:
        try:
            call.cancel()
        except Exception:
            pass


def _wait_for(calls: list, beat, on_result) -> None:
    """Wait for spawned GPU calls, calling beat(done, total) at least every HEARTBEAT_SECONDS.
    Any failure, including a closed job raised by beat, cancels every call."""
    pool = ThreadPoolExecutor(max_workers=len(calls))
    futures = {pool.submit(call.get): index for index, call in enumerate(calls)}
    pending = set(futures)
    try:
        while pending:
            done, pending = wait(pending, timeout=HEARTBEAT_SECONDS, return_when=FIRST_COMPLETED)
            for future in done:
                on_result(futures[future], future.result())
            beat(len(calls) - len(pending), len(calls))
    except BaseException:
        _cancel(calls)
        raise
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


def _qwen_synthesizer(preset: str):
    """Hook for colab_worker.process_claimed_job: fills missing chunk WAVs using GPU parts."""

    def synthesize_missing(items: list, beat) -> float:
        parts = group_parts([text for text, _ in items])
        beat(0, len(parts))  # stops before any GPU work if the job is already closed
        reference: dict = {}
        _wait_for([qwen_speech.spawn([], None, preset)], lambda done, total: beat(0, len(parts)), lambda _, result: reference.update(result))
        seconds = float(reference["seconds"])

        def save(index: int, result: dict) -> None:
            nonlocal seconds
            if len(result["wavs"]) != len(parts[index]):
                raise RuntimeError("A narration part returned the wrong number of clips.")
            seconds += float(result["seconds"])
            for item, wav in zip(parts[index], result["wavs"]):
                items[item][1].write_bytes(wav)

        calls = []
        try:
            for part in parts:
                calls.append(qwen_speech.spawn([items[i][0] for i in part], reference["reference"], preset))
        except BaseException:
            _cancel(calls)
            raise
        _wait_for(calls, beat, save)
        return seconds

    return synthesize_missing


def _execute_claimed(claimed: dict, use_alibaba: bool) -> str:
    sys.path.insert(0, "/root/scripts")
    import colab_narrator as cn
    import colab_worker as cw

    api_url = os.environ["PAGECHIME_API_URL"]
    secret = os.environ["NARRATION_WORKER_SECRET"]
    extra = {} if use_alibaba else {"synthesize_missing": _qwen_synthesizer(claimed["job"].get("voicePreset") or "stoic-calm")}
    try:
        out_zip = cw.process_claimed_job(
            api_url,
            secret,
            claimed,
            Path("/tmp/pagechime-worker"),
            allow_alibaba=use_alibaba,
            alibaba_fallback=use_alibaba,
            heartbeat_seconds=HEARTBEAT_SECONDS,
            **extra,
        )
        return str(out_zip)
    finally:
        cn.clear_model_cache()


@app.function(
    image=qwen_image,
    gpu="T4",
    timeout=2700,
    max_containers=10,
    retries=2,
)
def qwen_speech(texts: list[str], reference: bytes | None, preset: str) -> dict:
    """GPU speech. reference=None: design the job's voice once and return {"reference": WAV bytes}.
    Otherwise clone `reference` for each text and return {"wavs": [16-bit PCM WAV bytes]} in order.
    Both include "seconds" spent in this call."""
    sys.path.insert(0, "/root/scripts")
    import colab_narrator as cn
    import soundfile as sf

    started = time.monotonic()
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        if reference is None:
            cn.synthesize("qwen", "Hello.", work / "probe.wav", None, preset, work_dir=work)
            return {"reference": (work / f"qwen-ref-{preset}.wav").read_bytes(), "seconds": time.monotonic() - started}
        sample = work / "reference.wav"
        sample.write_bytes(reference)
        wavs = []
        for index, text in enumerate(texts):
            out = work / f"{index}.wav"
            cn.synthesize("qwen", text, out, sample, preset)
            data, rate = sf.read(str(out))
            sf.write(str(out), data, rate, subtype="PCM_16")
            wavs.append(out.read_bytes())
    return {"wavs": wavs, "seconds": time.monotonic() - started}


@app.function(
    image=cpu_image,
    timeout=7000,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
def run_qwen_job(claimed: dict) -> str:
    return _execute_claimed(claimed, use_alibaba=False)


@app.function(
    image=cpu_image,
    timeout=1800,
    max_containers=10,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
def run_alibaba_job(claimed: dict) -> str:
    sys.path.insert(0, "/root/scripts")
    import alibaba_tts as at
    import colab_worker as cw

    try:
        return _execute_claimed(claimed, use_alibaba=True)
    except cw.JobClosedError:
        raise
    except Exception as exc:
        detail = f": {exc}" if isinstance(exc, at.AlibabaTTSError) else ""
        print(f"Alibaba narration failed ({type(exc).__name__}{detail}); falling back to Modal Qwen.")
    try:
        run_qwen_job.spawn(claimed)  # Qwen failures mark the job failed themselves; no further fallback.
        return "fallback:qwen"
    except Exception as exc:
        try:
            api_url = os.environ["PAGECHIME_API_URL"]
            cw.patch_job(api_url, os.environ["NARRATION_WORKER_SECRET"], claimed["job"]["id"], status="failed", error=str(exc)[:400])
        except Exception:
            pass
        raise


def _dispatch(claimed: dict) -> str:
    """Start the run for the engine the user chose; returns the engine that will narrate or "failed"."""
    sys.path.insert(0, "/root/scripts")
    import alibaba_tts as at
    import colab_worker as cw

    job = claimed["job"]
    engine = job.get("engine")
    if engine not in WORKER_ENGINES:
        cw.patch_job(os.environ["PAGECHIME_API_URL"], os.environ["NARRATION_WORKER_SECRET"], job["id"], status="failed", error=UNAVAILABLE_VOICE)
        return "failed"
    if engine == "qwen-audio-plus":
        try:
            alibaba = at.load_config()
        except at.AlibabaConfigError:
            alibaba = None
        if alibaba is not None:
            run_alibaba_job.spawn(claimed)
            return engine
        print("Alibaba voice config is missing, incomplete or invalid; using Modal Qwen.")
    run_qwen_job.spawn(claimed)
    return "qwen"


@app.function(
    image=web_image,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
@modal.asgi_app()
def trigger():
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse

    sys.path.insert(0, "/root/scripts")
    import colab_worker as cw

    web = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @web.post("/")
    def start(request: Request):
        secret = os.environ.get("NARRATION_WORKER_SECRET", "")
        if not cw.worker_secret_matches(request.headers.get("x-worker-secret"), secret):
            return JSONResponse({"error": "Unauthorized."}, status_code=401)
        api_url = os.environ["PAGECHIME_API_URL"].rstrip("/")
        claimed = cw.api_request(f"{api_url}/worker/claim", "POST", secret, {"workerKind": "modal"})
        job = claimed.get("job")
        if not job:
            return {"ok": True, "jobId": None}
        return {"ok": True, "jobId": job["id"], "engine": _dispatch(claimed)}

    return web
