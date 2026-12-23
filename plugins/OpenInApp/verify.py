"""Smoke-test the exact JS digest and DLL ABI without launching any app."""
from ctypes import CDLL, CFUNCTYPE, POINTER, c_char_p, c_int, c_size_t, c_uint32, c_void_p, string_at
from hashlib import sha256
from pathlib import Path
import sys

path = Path(sys.argv[1] if len(sys.argv) > 1 else "dist/OpenInApp.dll").resolve()
script = Path(sys.argv[2] if len(sys.argv) > 2 else "OpenInApp.js")
digest = sha256(path.read_bytes()).hexdigest()
assert f'const digest = "{digest}";' in script.read_text(encoding="utf8")
dll = CDLL(str(path))
dll.sunbird_native_init.argtypes = [POINTER(c_uint32)]
dll.sunbird_native_init.restype = c_int
assert dll.sunbird_native_init(c_uint32(1)) == 0
assert dll.sunbird_native_init(c_uint32(0)) != 0
callback = CFUNCTYPE(None, c_void_p, c_void_p, c_size_t)


def check(function, arg, expected):
    replies = []
    response = callback(lambda _, ptr, n: replies.append(string_at(ptr, n)))
    function.argtypes = [c_char_p, c_size_t, callback, c_void_p]
    function.restype = None
    function(arg, len(arg), response, None)
    assert replies == [expected], replies


check(dll.status, b"", b"idle")
check(dll.preview, b"https://open.spotify.com/album/test", b"spotify:album:test")
check(dll.preview, b"https://t.me/example", b"tg://resolve?domain=example")
check(dll.preview, b"https://store.steampowered.com/app/123", b"steam://openurl/https://store.steampowered.com/app/123/")
check(dll.preview, b"https://open.spotify.com/album/\xff", b"")
check(dll.launch, b"invalid", b"invalid")
check(dll.status, b"", b"idle")
print("Verified digest, ABI, preview, rejection and idle status")
