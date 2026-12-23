import http.client
import json
import threading
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import helper


class HelperTests(unittest.TestCase):
    def setUp(self):
        self.server = helper.Service(SimpleNamespace(supported_languages=["en"]), 0)
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def post(self, route, payload, **extra):
        conn = http.client.HTTPConnection(helper.HOST, self.server.server_port, timeout=2)
        try:
            headers = {"X-Voice-Pair": self.server.pair[:24], "Content-Type": "application/json", **extra}
            conn.request("POST", route, json.dumps(payload), headers)
            res = conn.getresponse()
            return res.status, res.read().decode()
        finally:
            conn.close()

    def test_pairing_and_browser_rejection(self):
        self.assertEqual(self.post("/ready", {}), (200, self.server.pair[24:]))
        for bad in [{"Host": "example.org"}, {"Origin": "https://example.org"}, {"X-Voice-Pair": "bad"}]:
            self.assertEqual(self.post("/ready", {}, **bad)[0], 403)

    @patch.object(helper, "download")
    def test_invalid_inputs_stay_local(self, download):
        url = "https://cdn.discordapp.com/attachments/1/2/voice-message.ogg?ex=abcdef"
        for bad in [url.replace("https:", "http:"), url.replace(".com", ".com.example"),
                    url.replace("cdn.", "user@cdn."), url.replace("/2/", "/../"),
                    url.replace(".ogg", ".mp4"), url + "\r\n", url + "x" * 4096, None]:
            self.assertEqual(self.post("/start", {"url": bad, "language": ""})[0], 400)
        self.assertEqual(self.post("/start", {"url": url, "language": "zz"})[0], 400)
        download.assert_not_called()

    def test_result_is_single_use(self):
        with self.server.lock:
            self.server.job = "test"
        self.assertEqual(self.server.start("unused", ""), (409, ""))
        self.assertEqual(self.post("/result", {"id": "test"}), (202, ""))
        self.assertEqual(self.post("/result", {"id": "other"})[0], 404)
        with self.server.lock:
            self.server.expires = float("inf")
            self.server.result = (200, "¡Hola!")
        self.assertEqual(self.post("/result", {"id": "test"}), (200, "¡Hola!"))
        self.assertEqual(self.post("/result", {"id": "test"})[0], 404)

    def test_expiry(self):
        with self.server.lock:
            self.server.job = "expired"
            self.server.result = (200, "test")
        self.server.service_actions()
        self.assertIsNone(self.server.result)
        self.assertIsNone(self.server.job)

    @patch.object(helper.http.client, "HTTPSConnection")
    def test_cdn_redirect_and_size_limit(self, connection):
        response = connection.return_value.getresponse.return_value
        response.status = 302
        with self.assertRaises(OSError):
            helper.download("/attachments/1/2/a.ogg")
        connection.assert_called_once_with("cdn.discordapp.com", timeout=15)
        connection.return_value.request.assert_called_once_with("GET", "/attachments/1/2/a.ogg")
        response.status = 200
        with patch.object(helper, "MAX_BYTES", 5):
            response.read.return_value = b"123456"
            with self.assertRaises(helper.TooLarge):
                helper.download("/attachments/1/2/a.ogg")
            response.read.assert_called_once_with(6)

    def test_reject_other_formats(self):
        with self.assertRaises(ValueError):
            helper.decode(b"not ogg")


if __name__ == "__main__":
    unittest.main()
