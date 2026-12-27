"""Opt-in photos exercise the real standalone HTML and renderer, not live websites."""
from __future__ import annotations

import base64
import hashlib
import html
import importlib
import json
import shlex
import shutil
import ssl
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import pytest
from conftest import load_plugin_package
from test_standalone_browser import run_responsive_probe, standalone_bundle  # noqa: F401


GIF = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")


@pytest.mark.parametrize("version", [1, 2], ids=["original-board", "edited-board"])
def test_compiled_photo_opt_in(standalone_bundle: bytes, tmp_path: Path, version: int):  # noqa: F811 - pytest fixture
    chrome = next((p for name in ("google-chrome", "chromium", "chromium-browser", "chrome")
                   if (p := shutil.which(name))), None)
    openssl = shutil.which("openssl")
    if chrome is None or openssl is None:
        pytest.skip("Chrome/Chromium and openssl required for the synthetic TLS test")

    load_plugin_package()
    producer = importlib.import_module("hermes_genui.core.board_page_html")
    snapshot = importlib.import_module("hermes_genui.core.board_page_snapshot")
    cert, key = tmp_path / "cert.pem", tmp_path / "key.pem"
    subprocess.run([openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                    "-subj", "/CN=localhost", "-keyout", str(key), "-out", str(cert)],
                   check=True, capture_output=True, timeout=30)
    public = subprocess.check_output([openssl, "x509", "-in", str(cert), "-pubkey", "-noout"], timeout=10)
    der = subprocess.check_output([openssl, "pkey", "-pubin", "-outform", "DER"], input=public, timeout=10)
    pin = base64.b64encode(hashlib.sha256(der).digest()).decode("ascii")
    launcher = tmp_path / "chrome-photo-test"
    launcher.write_text("#!/bin/sh\nexec " + shlex.quote(chrome) + " " +
                        shlex.quote("--ignore-certificate-errors-spki-list=" + pin) + ' "$@"\n')
    launcher.chmod(0o700)
    requests = []
    parent = b""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            requests.append((self.path, self.headers.get("Referer"), self.headers.get("Cookie")))
            if self.path == "/probe.html":
                data, kind = parent, "text/html; charset=utf-8"
            elif self.path in ("/on.gif", "/off.gif"):
                data, kind = GIF, "image/gif"
            elif self.path == "/script.js":
                data, kind = b"globalThis.unexpectedScript = true", "application/javascript"
            else:
                data, kind = b"synthetic response", "text/plain"
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert), str(key))
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        base = f"https://127.0.0.1:{server.server_port}"
        frames = []
        for mode in ("off", "on"):
            board = [
                {"type": "text", "text": "Photo probe ready"},
                {"type": "images", "title": "Gallery", "images": [
                    {"url": base + "/" + mode + ".gif", "caption": "Synthetic photo", "source": "Synthetic credit"}
                ]},
                {"type": "drawing", "title": "Sun",
                 "svg": '<svg viewBox="0 0 40 20"><circle cx="20" cy="10" r="8"/></svg>'},
                {"type": "link", "text": "External link", "url": base + "/link"},
            ]
            if version == 2:
                board.extend([
                    {"type": "checklist", "items": ["Current edited item"]},
                    {"type": "form", "id": "trip", "title": "Trip", "fields": [
                        {"id": "where", "kind": "text", "label": "Where", "value": "Beach"},
                    ]},
                ])
                board = {"version": 2, "updated_at": "2026-12-12T00:00:00Z", "blocks": board}
            # Instrumentation is trusted test code, part of the hashed test
            # executable, not a model field or an extra CSP exception.
            probe = r"""
;(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const mode = MODE;
  const base = BASE;
  const PHOTO = "img:not(.hb-drawing-picture)";
  const root = document.getElementById("hb-standalone-root");
  try {
    for (let i = 0; i < 150; i++) {
      if (root.querySelector(".hb-drawing-picture")?.naturalWidth > 0 && (mode === "off" ||
          root.querySelector(PHOTO)?.naturalWidth > 0)) break;
      await pause(50);
    }
    const picture = root.querySelector(PHOTO);
    const drawing = root.querySelector(".hb-drawing-picture");
    const content = {
      opaque: self.origin === "null",
      correctPhoto: mode === "on" ? !!picture && picture.naturalWidth > 0 : !picture,
      correctLabel: mode === "on" ? root.textContent.includes("Synthetic credit") :
        root.textContent.includes("Photos hidden") && !root.textContent.includes("Synthetic credit"),
      drawingShown: drawing?.naturalWidth > 0 && !root.querySelector(".hb-drawing-missing"),
      noLinks: !root.querySelector("a[href], [download]"),
      noFailure: !root.querySelector(".hb-block-failed"),
      noReferrer: mode === "off" || picture?.referrerPolicy === "no-referrer",
    };
    if (EDITED) {
      const tick = root.querySelector('[role="checkbox"]');
      const send = [...root.querySelectorAll("button")].find(b => b.textContent.trim() === "Send");
      content.editedNotice = root.textContent.includes(
        "Answers here are not saved. Chat actions are off.");
      content.localTickInitiallyClear = tick?.getAttribute("aria-checked") === "false";
      content.sendDisabled = send?.disabled === true;
      tick?.click();
      for (let i = 0; i < 40 && tick?.getAttribute("aria-checked") !== "true"; i++) await pause(25);
      content.localTickWorks = tick?.getAttribute("aria-checked") === "true";
      content.noHostCapabilityRead = globalThis.hbEditedHostReads === 0;
    }
    const outcomes = {};
    outcomes.fetch = await fetch(base + "/fetch-" + mode, {credentials: "omit"})
      .then(() => "loaded", () => "blocked");
    const script = document.createElement("script");
    outcomes.script = await Promise.race([new Promise(resolve => {
      script.onload = () => resolve("loaded"); script.onerror = () => resolve("blocked");
      script.src = base + "/script.js"; document.body.append(script);
    }), pause(3000).then(() => "timeout")]);
    outcomes.dataImage = await Promise.race([new Promise(resolve => {
      const img = new Image(); img.onload = () => resolve("loaded"); img.onerror = () => resolve("blocked");
      img.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
      document.body.append(img);
    }), pause(3000).then(() => "timeout")]);
    parent.postMessage({mode, content, outcomes}, "*");
  } catch (error) { parent.postMessage({mode, error: String(error)}, "*"); }
})();
""".replace("MODE", json.dumps(mode)).replace("BASE", json.dumps(base)).replace("EDITED", json.dumps(version == 2))
            prelude = b""
            if version == 2:
                prelude = (b'globalThis.hbEditedHostReads = 0; '
                           b'Object.defineProperty(window, "hermes", {get() { '
                           b'globalThis.hbEditedHostReads++; return {}; }});\n')
            executable = prelude + standalone_bundle + b"\n" + probe.encode()
            page = producer.render_page(snapshot.BoardSnapshot(board, {}, version), renderer=executable,
                                        expected_sha256=hashlib.sha256(executable).hexdigest(),
                                        remote_images=mode == "on")
            frames.append(f'<iframe id="{mode}" sandbox="allow-scripts" style="width:375px;height:300px" '
                          f'srcdoc="{html.escape(page.html.decode(), quote=True)}"></iframe>')
        parent = ("""<!doctype html><meta charset="utf-8"><pre id="probe-progress">TLS photo probe</pre>
<pre id="probe-result">pending</pre><script>
const results = {};
window.addEventListener("message", event => {
  const m = event.data;
  if (!m || !["off", "on"].includes(m.mode)) return;
  if (event.source !== document.getElementById(m.mode)?.contentWindow || event.origin !== "null") return;
  results[m.mode] = m;
  if (results.off && results.on) document.getElementById("probe-result").textContent = JSON.stringify(results);
});</script>""" + "".join(frames)).encode()

        class Url:
            def as_uri(self):
                return base + "/probe.html"

        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        thread.start()
        try:
            result = json.loads(run_responsive_probe(str(launcher), Url(), tmp_path))
        finally:
            server.shutdown()
            thread.join(timeout=5)
        assert not thread.is_alive()
    print("TLS PHOTO PROBE:", json.dumps(result, sort_keys=True))
    print("TLS PHOTO REQUESTS:", json.dumps(requests))
    for mode in ("off", "on"):
        assert "error" not in result[mode], result[mode]
        assert all(result[mode]["content"].values()), result[mode]
        assert result[mode]["outcomes"] == {"fetch": "blocked", "script": "blocked", "dataImage": "loaded"}
    assert any(path == "/on.gif" for path, _, _ in requests), requests
    assert not any(path == "/off.gif" or path.startswith(("/fetch", "/script", "/link"))
                   for path, _, _ in requests), requests
    assert all(referrer is None and cookie is None for path, referrer, cookie in requests if path == "/on.gif")
