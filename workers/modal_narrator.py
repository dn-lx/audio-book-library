"""Modal Serverless GPU worker for automated PageChime narration & word alignment.

Qwen3-TTS is the only engine (Chatterbox was removed: its float WAV output broke
packaging). The `trigger` endpoint requires the `X-Worker-Secret` header to match
NARRATION_WORKER_SECRET, claims one queued job and spawns the Qwen GPU function,
which runs at most 10 containers at once. The worker sends a progress heartbeat per
text chunk and stops immediately if the backend reports the job closed (HTTP 409).
FastAPI is imported only inside the web function (it exists only in the web image).

Optional hosted engine: when both DASHSCOPE_API_KEY and ALIBABA_TTS_BASE_URL are set
in the `pagechime-narrator` secret (ALIBABA_TTS_VOICE is optional), `trigger` spawns
the CPU-only `run_alibaba_job` instead, which sends the book text to Alibaba Cloud's
hosted `qwen-audio-3.1-tts-plus` model for speech; word alignment still runs locally.
If that run fails (other than the job closing), the same job is handed once to
`run_qwen_job`, which redoes the whole book on the GPU and never uses Alibaba.
A partial or invalid Alibaba config logs a warning and uses Qwen.
"""
import os
from pathlib import Path
import sys

import modal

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

alibaba_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("faster-whisper==1.2.1")
    .add_local_dir("scripts", remote_path="/root/scripts")
)


def _execute_claimed(claimed: dict, use_alibaba: bool) -> str:
    sys.path.insert(0, "/root/scripts")
    import colab_narrator as cn
    import colab_worker as cw

    api_url = os.environ["PAGECHIME_API_URL"]
    secret = os.environ["NARRATION_WORKER_SECRET"]
    try:
        out_zip = cw.process_claimed_job(
            api_url,
            secret,
            claimed,
            Path("/tmp/pagechime-worker"),
            allow_alibaba=use_alibaba,
            alibaba_fallback=use_alibaba,
        )
        return str(out_zip)
    finally:
        cn.clear_model_cache()


@app.function(
    image=qwen_image,
    gpu="T4",
    timeout=1800,
    max_containers=10,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
def run_qwen_job(claimed: dict) -> str:
    return _execute_claimed(claimed, use_alibaba=False)


@app.function(
    image=alibaba_image,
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


@app.function(
    image=web_image,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
@modal.asgi_app()
def trigger():
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse

    sys.path.insert(0, "/root/scripts")
    import alibaba_tts as at
    import colab_worker as cw

    web = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @web.post("/")
    def start(request: Request):
        secret = os.environ.get("NARRATION_WORKER_SECRET", "")
        if not cw.worker_secret_matches(request.headers.get("x-worker-secret"), secret):
            return JSONResponse({"error": "Unauthorized."}, status_code=401)
        try:
            alibaba = at.load_config()
        except at.AlibabaConfigError:
            print("Alibaba voice config is incomplete or invalid; using Modal Qwen.")
            alibaba = None
        api_url = os.environ["PAGECHIME_API_URL"].rstrip("/")
        claimed = cw.api_request(f"{api_url}/worker/claim", "POST", secret, {"workerKind": "modal"})
        job = claimed.get("job")
        if not job:
            return {"ok": True, "jobId": None}
        job["engine"] = "qwen"
        if alibaba is not None:
            run_alibaba_job.spawn(claimed)
        else:
            run_qwen_job.spawn(claimed)
        return {"ok": True, "jobId": job["id"], "engine": "qwen"}

    return web
