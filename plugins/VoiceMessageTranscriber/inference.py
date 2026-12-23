"""Run through the actual JS, loopback helper, decoder and Whisper on synthetic audio."""
import io
import subprocess
import sys
import threading
from pathlib import Path
from unittest.mock import patch

import av

import helper


def ogg(wave_path):
    output = io.BytesIO()
    with av.open(wave_path) as source, av.open(output, "w", format="ogg") as dest:
        stream = dest.add_stream("libopus", rate=48000)
        stream.cctx.layout = "mono"
        for frame in source.decode(audio=0):
            for packet in stream.encode(frame):
                dest.mux(packet)
        for packet in stream.encode(None):
            dest.mux(packet)
    return output.getvalue()


if __name__ == "__main__":
    recording = ogg(sys.argv[1])
    with patch.object(helper, "download", return_value=recording) as stub, \
            helper.Service(helper.load_model(), 0) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            subprocess.run(["node", str(Path(__file__).with_name("test.cjs")), "--inference"],
                           input=f"{server.pair} {server.server_port}", text=True, check=True, timeout=45)
            stub.assert_called_once_with("/attachments/123/456/voice-message.ogg?ex=a&is=b&hm=c&")
        finally:
            server.shutdown()
