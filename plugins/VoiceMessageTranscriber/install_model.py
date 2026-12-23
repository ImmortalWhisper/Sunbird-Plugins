"""One-time download. This module never processes voice messages."""

import hashlib
import urllib.request
from pathlib import Path

MODEL = Path(__file__).resolve().parent / "model"
BASE = "https://huggingface.co/Systran/faster-whisper-tiny/resolve/d90ca5fe260221311c53c58e660288d3deb8d356/"
FILES = {
    "config.json": "a73a28cdfe1c43ccc7202fa333d1f89c202477271407ae9a7f19afa52039cac8",
    "tokenizer.json": "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab",
    "vocabulary.txt": "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913",
    "model.bin": "dcb76c6586fc06cbdac6dd21f14cfd129cc4cdd9dce19bf4ffa62e59cbe6e6d1",
}


def valid(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest() == digest


def install():
    MODEL.mkdir(exist_ok=True)
    for name, digest in FILES.items():
        target = MODEL / name
        if valid(target, digest):
            continue
        temp = target.with_suffix(".part")
        print(f"Downloading {name}...", flush=True)
        with urllib.request.urlopen(BASE + name, timeout=90) as response, temp.open("wb") as f:
            while chunk := response.read(1024 * 1024):
                f.write(chunk)
        if not valid(temp, digest):
            raise SystemExit(f"Could not verify {name}. Please rerun setup.")
        temp.replace(target)
    print("Whisper tiny model verified. Run start.cmd to begin.")


if __name__ == "__main__":
    install()
