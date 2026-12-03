"""Modal Serverless GPU worker for automated PageChime narration & word alignment.

Qwen3-TTS is the only engine (Chatterbox was removed: its float WAV output broke
packaging). The `trigger` endpoint requires the `X-Worker-Secret` header to match
NARRATION_WORKER_SECRET, claims one queued job and spawns the Qwen GPU function,
which runs at most 10 containers at once. The worker sends a progress heartbeat per
text chunk and stops immediately if the backend reports the job closed (HTTP 409).
FastAPI is imported only inside the web function (it exists only in the web image).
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


def _execute_claimed(claimed: dict) -> str:
    sys.path.insert(0, "/root/scripts")
    import colab_narrator as cn
    import colab_worker as cw

    api_url = os.environ["PAGECHIME_API_URL"]
    secret = os.environ["NARRATION_WORKER_SECRET"]
    try:
        out_zip = cw.process_claimed_job(api_url, secret, claimed, Path("/tmp/pagechime-worker"))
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
    return _execute_claimed(claimed)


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
        job["engine"] = "qwen"
        run_qwen_job.spawn(claimed)
        return {"ok": True, "jobId": job["id"], "engine": "qwen"}

    return web
