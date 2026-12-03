"""Alibaba Cloud Model Studio (DashScope) hosted TTS for PageChime narration (standard library only).

Enabled only when DASHSCOPE_API_KEY and ALIBABA_TTS_BASE_URL are both set; ALIBABA_TTS_VOICE is optional.
Book text is sent to Alibaba when enabled. Error messages are safe to show an end user.
"""
import http.client
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

MODEL = "qwen-audio-3.1-tts-plus"
DEFAULT_VOICE = "longanhuan_v3.1"
SYNTH_PATH = "/api/v1/services/audio/tts/SpeechSynthesizer"
HOST_SUFFIX = ".aliyuncs.com"
MAX_AUDIO_BYTES = 20 * 1024 * 1024
MAX_ATTEMPTS = 4
RETRY_DELAYS = (2, 6, 15)  # total 23 s, under 60 s
REQUEST_TIMEOUT = 60


class AlibabaTTSError(RuntimeError):
    """Error whose message is safe to show an end user."""


class AlibabaConfigError(AlibabaTTSError):
    pass


class _RetryableError(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.safe_message = message


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, "Redirect refused", headers, fp)


_opener = urllib.request.build_opener(_NoRedirect())
_sleep = time.sleep


def _open(req: urllib.request.Request, timeout: int):
    return _opener.open(req, timeout=timeout)


def _safe_code(value) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "", str(value or ""))[:60]


def _host_ok(parsed: urllib.parse.ParseResult) -> bool:
    host = (parsed.hostname or "").lower()
    return bool(host) and host.endswith(HOST_SUFFIX) and parsed.username is None and parsed.password is None and "@" not in parsed.netloc


def load_config(environ=None) -> dict | None:
    env = os.environ if environ is None else environ
    key = (env.get("DASHSCOPE_API_KEY") or "").strip()
    base = (env.get("ALIBABA_TTS_BASE_URL") or "").strip()
    if not key and not base:
        return None
    if not key or not base:
        raise AlibabaConfigError("Alibaba TTS is partly configured: DASHSCOPE_API_KEY and ALIBABA_TTS_BASE_URL must both be set.")
    try:
        parsed = urllib.parse.urlparse(base)
        _ = parsed.port
    except ValueError:
        parsed = None
    if (
        parsed is None
        or parsed.scheme != "https"
        or not _host_ok(parsed)
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.params
        or parsed.fragment
    ):
        raise AlibabaConfigError("ALIBABA_TTS_BASE_URL must be an https URL on an aliyuncs.com host with no path or query.")
    voice = (env.get("ALIBABA_TTS_VOICE") or "").strip() or DEFAULT_VOICE
    return {"api_key": key, "base_url": base.rstrip("/"), "voice": voice, "model": MODEL}


def _http_error(exc: urllib.error.HTTPError, what: str):
    code = ""
    try:
        body = exc.read(65536) if exc.fp is not None else b""
        data = json.loads(body.decode("utf-8")) if body else {}
        if isinstance(data, dict):
            code = _safe_code(data.get("code"))
    except Exception:  # noqa: BLE001
        code = ""
    detail = f"HTTP {int(exc.code)}" + (f", {code}" if code else "")
    message = f"Alibaba speech {what} failed ({detail})."
    if exc.code == 429 or 500 <= exc.code < 600:
        return _RetryableError(message)
    return AlibabaTTSError(message)


def _request_audio_url(config: dict, text: str, instruction: str) -> str:
    body = {
        "model": config["model"],
        "input": {
            "text": text,
            "voice": config["voice"],
            "format": "wav",
            "sample_rate": 24000,
            "language_hints": ["en"],
            "instruction": instruction,
        },
    }
    req = urllib.request.Request(
        config["base_url"] + SYNTH_PATH,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {config['api_key']}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with _open(req, REQUEST_TIMEOUT) as resp:
            raw = resp.read(1024 * 1024)
    except urllib.error.HTTPError as exc:
        raise _http_error(exc, "request") from None
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError):
        raise _RetryableError("Alibaba speech request failed (network error).") from None
    try:
        data = json.loads(raw.decode("utf-8"))
        url = data["output"]["audio"]["url"]
        if not isinstance(url, str) or not url:
            raise ValueError
    except Exception:  # noqa: BLE001
        code = ""
        try:
            code = _safe_code(data.get("code"))  # type: ignore[union-attr]
        except Exception:  # noqa: BLE001
            pass
        raise AlibabaTTSError("Alibaba speech returned no audio" + (f" ({code})." if code else ".")) from None
    return url


def _safe_download_url(url: str) -> str:
    try:
        parsed = urllib.parse.urlparse(url)
        _ = parsed.port
    except ValueError:
        raise AlibabaTTSError("Alibaba speech returned an invalid audio link.") from None
    if parsed.scheme not in ("http", "https") or not _host_ok(parsed):
        raise AlibabaTTSError("Alibaba speech returned an audio link on an unexpected host.")
    return urllib.parse.urlunparse(parsed._replace(scheme="https"))


def _download(url: str) -> bytes:
    req = urllib.request.Request(_safe_download_url(url), method="GET")
    try:
        with _open(req, REQUEST_TIMEOUT) as resp:
            data = resp.read(MAX_AUDIO_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise _http_error(exc, "download") from None
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError):
        raise _RetryableError("Alibaba speech download failed (network error).") from None
    if len(data) > MAX_AUDIO_BYTES:
        raise AlibabaTTSError("Alibaba speech audio is too large.")
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise AlibabaTTSError("Alibaba speech returned audio that is not a WAV file.")
    return data


def synthesize(config: dict, text: str, target: Path, instruction: str) -> None:
    """Synthesize one text chunk into a WAV file at `target`."""
    last = "Alibaba speech failed."
    for attempt in range(MAX_ATTEMPTS):
        if attempt:
            _sleep(RETRY_DELAYS[attempt - 1])
        try:
            audio = _download(_request_audio_url(config, text, instruction))
        except _RetryableError as exc:
            last = exc.safe_message
            continue
        Path(target).write_bytes(audio)
        return
    raise AlibabaTTSError(last)
