"""Exercise additional browser restrictions using synthetic local resources.

These tests do not provide a production bridge or host privileges.
"""
from __future__ import annotations

import html
import json
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit

import pytest

from test_standalone_browser import (
    run_responsive_probe,
    script_hash,
    standalone_bundle,  # noqa: F401 - shared pytest fixture
)
from test_standalone_network import HttpProbePage


CHILD_PROBE = """
(async () => {
  const mode = document.body.dataset.mode;
  const base = document.body.dataset.base;
  const violations = [];
  const checks = {};
  const outcomes = {};

  const report = result => parent.postMessage({
    type: "standalone-api-test",
    mode,
    result,
  }, "*");

  document.addEventListener("securitypolicyviolation", event => {
    violations.push({
      directive: event.effectiveDirective,
      uri: event.blockedURI,
      disposition: event.disposition,
    });
  });

  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  const bounded = promise => Promise.race([
    promise,
    pause(3000).then(() => "timeout"),
  ]);

  const waitFor = async (label, condition) => {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await pause(50);
    }
    throw new Error("Timed out: " + label);
  };

  try {
    checks.opaqueOrigin = self.origin === "null";

    if (mode === "blocked") {
      const root = document.getElementById("hb-standalone-root");

      await waitFor("renderer", () =>
        root.querySelector(".hb-blocks") &&
        root.textContent.includes("Browser API isolation ready")
      );

      await pause(100);

      checks.rendererNoFailures =
        !root.querySelector(".hb-block-failed");

      checks.rendererNoCspViolations = violations.length === 0;
    }

    // A load event alone is not evidence of successful framing.
    // Require a message from the nested document's actual window.
    const nested = document.createElement("iframe");
    let nestedListener;

    outcomes.nested = await bounded(new Promise(resolve => {
      nestedListener = event => {
        if (
          event.source === nested.contentWindow &&
          event.origin === "null" &&
          event.data === "nested-ready"
        ) {
          resolve("loaded");
        }
      };

      window.addEventListener("message", nestedListener);

      nested.src = `${base}/${mode}/nested`;
      document.body.append(nested);
    }));

    window.removeEventListener("message", nestedListener);
    nested.remove();

    // Blob workers test worker-src independently of HTTP CORS.
    const blob = new Blob(
      ['postMessage("worker-ready");'],
      {type: "application/javascript"}
    );

    const workerUrl = URL.createObjectURL(blob);
    let worker;

    try {
      outcomes.worker = await bounded(new Promise(resolve => {
        try {
          worker = new Worker(workerUrl);

          worker.onmessage = event => resolve(
            event.data === "worker-ready" ? "loaded" : "unexpected-message"
          );

          worker.onerror = () => resolve("error");
        } catch (error) {
          resolve("error");
        }
      }));
    } finally {
      worker?.terminate();
      URL.revokeObjectURL(workerUrl);
    }

    // Return value is diagnostic only; server receipt is authoritative.
    try {
      outcomes.beaconReturn = navigator.sendBeacon(
        `${base}/${mode}/beacon`,
        "synthetic-test-data"
      );
    } catch (error) {
      outcomes.beaconReturn = error.name;
    }

    if (mode === "blocked") {
      await waitFor("CSP enforcement", () =>
        ["frame-src", "worker-src", "connect-src"].every(
          directive => violations.some(
            item => item.directive === directive
          )
        )
      );
    }

    await pause(150);

    report({checks, outcomes, violations});
  } catch (error) {
    report({
      error: String(error),
      stack: error.stack,
      checks,
      outcomes,
      violations,
    });
  }
})();
"""


PARENT_PROBE = """
(() => {
  const results = {};

  window.addEventListener("message", event => {
    if (event.origin !== "null") return;
    if (event.data?.type !== "standalone-api-test") return;

    const mode = event.data.mode;
    if (mode !== "control" && mode !== "blocked") return;

    const frame = document.getElementById(mode + "-frame");

    if (!frame || event.source !== frame.contentWindow) return;

    results[mode] = {
      origin: event.origin,
      sandbox: frame.getAttribute("sandbox"),
      isolated: frame.contentDocument === null,
      result: event.data.result,
    };

    document.getElementById("probe-progress").textContent =
      "Received: " + Object.keys(results).join(", ");

    if (results.control && results.blocked) {
      document.getElementById("probe-result").textContent =
        JSON.stringify(results);
    }
  });
})();
"""


def make_child(base: str, mode: str, bundle: str, scheme: str) -> str:
    page = '<!doctype html><html><head><meta charset="utf-8">'

    if mode == "blocked":
        policy = (
            "default-src 'none'; "
            f"script-src {script_hash(bundle)} {script_hash(CHILD_PROBE)}; "
            "style-src 'unsafe-inline'; "
            "connect-src 'none'; img-src data:; "
            "object-src 'none'; frame-src 'none'; "
            "worker-src 'none'; base-uri 'none'; form-action 'none'"
        )

        page += (
            '<meta http-equiv="Content-Security-Policy" content="'
            + html.escape(policy, quote=True)
            + '">'
        )

    page += (
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        + f"<style>html {{ color-scheme: {scheme}; }}</style>"
        + f'</head><body data-mode="{mode}" '
        + f'data-base="{html.escape(base, quote=True)}">'
        + '<div id="hb-standalone-root"></div>'
    )

    if mode == "blocked":
        data = [
            {"type": "text", "text": "Browser API isolation ready"},
        ]

        payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")

        page += (
            '<script type="application/json" id="hb-standalone-data">'
            + payload
            + "</script>"
        )

    page += "<script>" + CHILD_PROBE + "</script>"

    if mode == "blocked":
        page += "<script>" + bundle + "</script>"

    return page + "</body></html>"


@pytest.mark.parametrize(
    ("width", "height", "scheme"),
    [
        (1100, 900, "light"),
        (375, 300, "dark"),
    ],
    ids=["desktop-light", "phone-dark"],
)
def test_compiled_standalone_browser_apis(
    standalone_bundle: bytes,  # noqa: F811 - imported pytest fixture
    tmp_path: Path,
    width: int,
    height: int,
    scheme: str,
):
    chrome = next(
        (
            binary
            for name in ("google-chrome", "chromium", "chromium-browser", "chrome")
            if (binary := shutil.which(name))
        ),
        None,
    )

    if chrome is None:
        pytest.skip("Chrome/Chromium unavailable")

    bundle = standalone_bundle.decode("utf-8")

    assert "</script" not in bundle.lower()
    assert "</script" not in CHILD_PROBE.lower()

    requests = []
    beacon_received = Event()
    page_bytes = b""

    nested_page = (
        b'<!doctype html><meta charset="utf-8">'
        b'<script>parent.postMessage("nested-ready", "*")</script>'
    )

    class Handler(BaseHTTPRequestHandler):
        def respond(self, status, data, content_type):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            path = urlsplit(self.path).path
            requests.append(("GET", path))

            if path == "/probe.html":
                self.respond(200, page_bytes, "text/html; charset=utf-8")
            elif path in ("/control/nested", "/blocked/nested"):
                self.respond(200, nested_page, "text/html; charset=utf-8")
            else:
                self.respond(404, b"not found", "text/plain")

        def do_POST(self):
            path = urlsplit(self.path).path
            length = int(self.headers.get("Content-Length", "0"))

            if length > 1024:
                self.respond(413, b"too large", "text/plain")
                return

            data = self.rfile.read(length)
            requests.append(("POST", path, data.decode("utf-8", errors="replace")))

            self.respond(200, b"received", "text/plain")

            if path == "/control/beacon":
                beacon_received.set()

        def log_message(self, format, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        base = f"http://127.0.0.1:{server.server_port}"

        control = make_child(base, "control", bundle, scheme)
        restricted = make_child(base, "blocked", bundle, scheme)

        page = (
            '<!doctype html><html><head><meta charset="utf-8"></head>'
            '<body style="margin:0">'
            '<pre id="probe-progress">Waiting for browser API probes</pre>'
            '<pre id="probe-result">pending</pre>'
            '<script>' + PARENT_PROBE + '</script>'
            '<iframe id="control-frame" sandbox="allow-scripts" '
            'style="width:320px;height:100px" srcdoc="'
            + html.escape(control, quote=True)
            + '"></iframe>'
            '<iframe id="blocked-frame" sandbox="allow-scripts" '
            + f'style="display:block;border:0;width:{width}px;height:{height}px" '
            + 'srcdoc="'
            + html.escape(restricted, quote=True)
            + '"></iframe></body></html>'
        )

        page_bytes = page.encode("utf-8")

        thread = Thread(
            target=server.serve_forever,
            kwargs={"poll_interval": 0.05},
            daemon=True,
        )

        thread.start()

        try:
            # Allow an accepted beacon to arrive before browser shutdown.
            def wait_for_beacon(_cdp):
                beacon_received.wait(timeout=3)

            raw = run_responsive_probe(
                chrome,
                HttpProbePage(base + "/probe.html"),
                tmp_path,
                after_probe=wait_for_beacon,
            )

            result = json.loads(raw)
        finally:
            server.shutdown()
            thread.join(timeout=5)

        assert not thread.is_alive()

    print(
        f"\nBROWSER API SANDBOX {width}x{height} {scheme}: "
        + json.dumps(result, sort_keys=True)
    )

    print("HTTP REQUESTS: " + json.dumps(requests))

    for mode in ("control", "blocked"):
        frame = result[mode]

        assert frame["origin"] == "null"
        assert frame["sandbox"] == "allow-scripts"
        assert frame["isolated"]

        probe = frame["result"]

        assert "error" not in probe, probe
        assert all(probe["checks"].values()), probe

    control = result["control"]["result"]
    blocked = result["blocked"]["result"]

    assert control["outcomes"]["nested"] == "loaded", control
    assert control["outcomes"]["worker"] == "loaded", control
    assert not control["violations"]

    assert blocked["outcomes"]["nested"] == "timeout", blocked
    assert blocked["outcomes"]["worker"] in ("error", "timeout"), blocked

    directives = {
        item["directive"]
        for item in blocked["violations"]
    }

    assert {"frame-src", "worker-src", "connect-src"} <= directives

    assert all(
        item["disposition"] == "enforce"
        for item in blocked["violations"]
    ), blocked["violations"]

    assert ("GET", "/control/nested") in requests

    assert (
        "POST", "/control/beacon", "synthetic-test-data"
    ) in requests

    assert not any(
        record[1].startswith("/blocked/")
        for record in requests
    ), requests
