"""Local, on-demand Whisper service for VoiceMessageTranscriber on Windows."""

import http.client
import io
import json
import os
import re
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from itertools import chain
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

import av
import numpy as np
from faster_whisper import WhisperModel

HOST = "127.0.0.1"
PORT = 48962
CDN = "cdn.discordapp.com"
URL = re.compile(
    r"https://cdn\.discordapp\.com(/attachments/[0-9]{1,20}/[0-9]{1,20}/"
    r"[a-zA-Z0-9_-]+\.ogg(?:\?[a-zA-Z0-9._~%&=+-]+)?)"
)
MAX_BYTES = 12 * 1024 * 1024
RATE = 16000
MAX_SAMPLES = RATE * 600


class TooLarge(Exception):
    pass


def download(path):
    # The authority is fixed. No redirects, cookies or Discord session headers.
    conn = http.client.HTTPSConnection(CDN, timeout=15)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        if response.status != 200:
            raise OSError("Attachment unavailable")
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise TooLarge
        return data
    finally:
        conn.close()


def decode(data):
    """Force Ogg/Opus, resample in memory and bound decoded duration."""
    if not data.startswith(b"OggS"):
        raise ValueError("Not an Ogg file")
    pcm = np.empty(MAX_SAMPLES, dtype=np.float32)
    end = 0
    resampler = av.AudioResampler(format="flt", layout="mono", rate=RATE)
    with av.open(io.BytesIO(data), format="ogg", options={"protocol_whitelist": "pipe"}) as src:
        if len(src.streams) != 1 or src.streams.audio[0].codec_context.name not in ("opus", "libopus"):
            raise ValueError("Expected a single Opus track")
        # A final None flushes delayed samples from the resampler.
        for frame in chain(src.decode(audio=0), [None]):
            if frame is not None:
                frame.pts = None
            for chunk in resampler.resample(frame):
                if end + chunk.samples > MAX_SAMPLES:
                    raise TooLarge
                pcm[end:end + chunk.samples] = chunk.to_ndarray()[0]
                end += chunk.samples
    if not end:
        raise ValueError("Empty track")
    return pcm[:end]


def load_model():
    path = Path(__file__).resolve().parent / "model"
    if not (path / "model.bin").is_file():
        raise SystemExit("Run setup.cmd to install the Whisper model first.")
    return WhisperModel(str(path), device="cpu", compute_type="int8", cpu_threads=3,
                        local_files_only=True)


class Service(HTTPServer):
    """One worker at a time. The HTTP thread only accepts jobs and polls."""

    allow_reuse_address = False

    def __init__(self, model, port=PORT):
        super().__init__((HOST, port), Handler)
        self.model = model
        self.pair = secrets.token_hex(24)
        self.lock = threading.Lock()
        self.job = None
        self.result = None
        self.expires = 0

    def service_actions(self):
        with self.lock:
            if self.result and time.monotonic() >= self.expires:
                self.job = self.result = None

    def start(self, path, language):
        with self.lock:
            if self.job:
                return 409, ""
            self.job = secrets.token_hex(16)
            threading.Thread(target=self.process, args=(path, language), daemon=True).start()
            return 202, self.job

    def process(self, path, language):
        try:
            try:
                data = download(path)
            except (OSError, http.client.HTTPException):
                result = (410, "")
            else:
                samples = decode(data)
                segments, _ = self.model.transcribe(
                    samples, language=language or None, beam_size=3,
                    vad_filter=True, condition_on_previous_text=False,
                )
                result = (200, "".join(s.text for s in segments).strip())
        except TooLarge:
            result = (413, "")
        except Exception:
            # Decoder exceptions can contain sensitive data.
            result = (422, "")
        with self.lock:
            self.result = result
            self.expires = time.monotonic() + 30

    def poll(self, job):
        with self.lock:
            if not self.job or job != self.job:
                return 404, ""
            if self.result is None:
                return 202, ""
            output = self.result
            self.job = self.result = None
            return output

    def handle_error(self, request, client_address):
        # Avoid writing request data or tracebacks to the terminal.
        pass


class Handler(BaseHTTPRequestHandler):
    timeout = 4

    def log_message(self, *args):
        pass

    def reply(self, status, text=""):
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        server = self.server
        key = self.headers.get("X-Voice-Pair", "")
        if (self.headers.get("Host") != f"{HOST}:{server.server_port}"
                or "Origin" in self.headers or "Transfer-Encoding" in self.headers
                or not key.isascii() or not secrets.compare_digest(key, server.pair[:24])):
            return self.reply(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096 or self.headers.get_content_type() != "application/json":
                return self.reply(400)
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                return self.reply(400)
        except (ValueError, RecursionError):
            return self.reply(400)
        if self.path == "/ready":
            return self.reply(200, server.pair[24:])
        if self.path == "/result":
            return self.reply(*server.poll(payload.get("id")))
        if self.path != "/start":
            return self.reply(404)
        url, language = payload.get("url"), payload.get("language")
        match = isinstance(url, str) and URL.fullmatch(url)
        if not match or not isinstance(language, str) or (
                language and language not in server.model.supported_languages):
            return self.reply(400)
        self.reply(*server.start(match[1], language))


if __name__ == "__main__":
    with Service(load_model()) as service:
        print("Paste this pairing code in Voice Message Transcriber settings:")
        print(service.pair)
        print("Ready. Leave this window open. Press Ctrl+C to quit.")
        try:
            service.serve_forever()
        except KeyboardInterrupt:
            pass
