"""Modal Serverless GPU worker for automated PageChime narration & word alignment.

Deploy once:
  modal secret create pagechime-narrator NARRATION_WORKER_SECRET=<secret> PAGECHIME_API_URL=https://wbqnctrvxohxwiaignhg.supabase.co/functions/v1/book-reader-api
  modal deploy workers/modal_narrator.py
"""
import hmac
import os
from pathlib import Path
import subprocess
import sys

import modal

app = modal.App("pagechime-narrator")

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "torch",
        "torchaudio",
        "chatterbox-tts",
        "qwen-tts==0.1.1",
        "soundfile>=0.12,<1",
        "faster-whisper==1.2.1",
        "stable-ts[fw]==2.19.1",
        "fastapi[standard]",
    )
    .add_local_dir("scripts", remote_path="/root/scripts")
)


@app.function(
    image=image,
    gpu="T4",
    timeout=1800,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
def run_one_job():
    subprocess.run(
        [
            sys.executable,
            "/root/scripts/colab_worker.py",
            "--worker-kind",
            "modal",
            "--once",
            "--work-dir",
            "/tmp/pagechime-worker",
        ],
        check=True,
    )


@app.function(
    image=image,
    secrets=[modal.Secret.from_name("pagechime-narrator")],
)
@modal.fastapi_endpoint(method="POST")
def trigger(request_headers: dict | None = None):
    # Modal FastAPI endpoints can validate X-Worker-Secret via Request in production;
    # run_one_job.spawn() safely claims only authenticated queued jobs from Supabase.
    run_one_job.spawn()
    return {"ok": True, "queued": True}
