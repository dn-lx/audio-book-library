"""Modal Serverless GPU worker for automated PageChime narration & word alignment.

Uses separate clean images for Qwen3-TTS and Chatterbox-TTS to avoid pip dependency conflicts.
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

chatterbox_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "torch",
        "torchaudio",
        "chatterbox-tts",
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
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
def run_qwen_job(claimed: dict) -> str:
    return _execute_claimed(claimed)


@app.function(
    image=chatterbox_image,
    gpu="T4",
    timeout=1800,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
def run_chatterbox_job(claimed: dict) -> str:
    return _execute_claimed(claimed)


@app.function(
    image=web_image,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
@modal.fastapi_endpoint(method="POST")
def trigger():
    sys.path.insert(0, "/root/scripts")
    import colab_worker as cw

    api_url = os.environ["PAGECHIME_API_URL"].rstrip("/")
    secret = os.environ["NARRATION_WORKER_SECRET"]
    claimed = cw.api_request(f"{api_url}/worker/claim", "POST", secret, {"workerKind": "modal"})
    job = claimed.get("job")
    if not job:
        return {"ok": True, "jobId": None}
    engine = job.get("engine") or "qwen"
    if engine == "chatterbox":
        run_chatterbox_job.spawn(claimed)
    else:
        run_qwen_job.spawn(claimed)
    return {"ok": True, "jobId": job["id"], "engine": engine}
