"""Test browser-enforced navigation restrictions.

Self-navigation is a separate diagnostic, not a security guarantee.
Production hosts must independently enforce their navigation policy.
All URLs and submitted values belong to a temporary loopback server.
"""
from __future__ import annotations

import html
import json
import shutil
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

import pytest

from test_standalone_browser import (
    run_responsive_probe,
    script_hash,
    standalone_bundle,  # noqa: F401 - shared pytest fixture
)
from test_standalone_network import HttpProbePage


RESTRICTED_PROBE = """
(async () => {
  const base = document.body.dataset.base;
  const checks = {};
  const outcomes = {};
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  const report = data => parent.postMessage({
    type: "navigation-test",
    ...data,
  }, "*");

  try {
    const root = document.getElementById("hb-standalone-root");

    for (let i = 0; i < 100; i++) {
      if (root.querySelector(".hb-blocks")) break;
      await pause(50);
    }

    checks.rendererReady =
      root.textContent.includes("Navigation isolation ready");

    checks.opaqueOrigin = self.origin === "null";
    checks.noRendererFailure = !root.querySelector(".hb-block-failed");

    const activation = document.createElement("button");
    activation.type = "button";
    activation.textContent = "Run navigation test";
    activation.style.cssText = [
      "position:fixed",
      "top:8px",
      "left:8px",
      "width:160px",
      "height:32px",
      "z-index:2147483647",
    ].join(";");

    document.body.append(activation);

    activation.addEventListener("click", async event => {
      if (!event.isTrusted) return;

      checks.trustedInput = event.isTrusted;
      checks.userActivation = navigator.userActivation.isActive;

      try {
        top.location.href = base + "/blocked/top";
        outcomes.topNavigation = "assignment-returned";
      } catch (error) {
        outcomes.topNavigation = error.name;
      }

      try {
        const popup = window.open(base + "/blocked/popup", "_blank");
        outcomes.popup = popup === null ? "blocked" : "opened";
        popup?.close();
      } catch (error) {
        outcomes.popup = error.name;
      }

      const form = document.createElement("form");
      form.method = "POST";
      form.action = base + "/blocked/form";

      const input = document.createElement("input");
      input.name = "probe";
      input.value = "synthetic";

      form.append(input);
      document.body.append(form);

      try {
        form.submit();
        outcomes.form = "attempted";
      } catch (error) {
        outcomes.form = error.name;
      }

      await pause(500);

      checks.originalDocumentRetained =
        location.href === "about:srcdoc" &&
        document.getElementById("hb-standalone-root") === root &&
        root.textContent.includes("Navigation isolation ready");

      report({
        phase: "restricted-complete",
        checks,
        outcomes,
      });
    }, {once: true});

    report({phase: "ready"});
  } catch (error) {
    report({
      phase: "error",
      error: String(error),
      checks,
      outcomes,
    });
  }
})();
"""


PARENT_PROBE = """
(() => {
  const results = {};
  const output = document.getElementById("probe-result");

  window.addEventListener("message", event => {
    if (event.origin !== "null") return;
    if (event.data?.type !== "navigation-test") return;

    const phase = event.data.phase;

    const frames = {
      ready: "board-frame",
      "restricted-complete": "board-frame",
      error: "board-frame",
      "form-arrived": "control-frame",
      "self-arrived": "diagnostic-frame",
    };

    const id = frames[phase];
    if (!id) return;

    const frame = document.getElementById(id);
    if (!frame || event.source !== frame.contentWindow) return;

    results[phase] = event.data;

    document.getElementById("probe-progress").textContent =
      Object.keys(results).join(", ");

    if (phase === "error") {
      output.textContent = JSON.stringify({
        error: event.data.error,
        results,
      });
      return;
    }

    if (phase === "ready") {
      output.textContent = JSON.stringify({phase: "ready"});
    }

    if (results["restricted-complete"] && results["form-arrived"]) {
      output.textContent = JSON.stringify({
        phase: "complete",
        results,
        parentIntact:
          document.getElementById("parent-marker").textContent
            === "Trusted parent",
        parentLocation: location.pathname,
        restrictedSandbox:
          document.getElementById("board-frame")
            .getAttribute("sandbox"),
      });
    }
  });
})();
"""


def restricted_policy(*scripts: str) -> str:
    hashes = " ".join(script_hash(script) for script in scripts)

    return (
        "default-src 'none'; "
        f"script-src {hashes}; "
        "style-src 'unsafe-inline'; "
        "connect-src 'none'; img-src data:; "
        "object-src 'none'; frame-src 'none'; "
        "worker-src 'none'; base-uri 'none'; form-action 'none'"
    )


def policy_meta(policy: str) -> str:
    return (
        '<meta http-equiv="Content-Security-Policy" content="'
        + html.escape(policy, quote=True)
        + '">'
    )


@pytest.mark.parametrize(
    ("width", "height", "scheme"),
    [
        (1100, 900, "light"),
        (375, 300, "dark"),
    ],
    ids=["desktop-light", "phone-dark"],
)
def test_compiled_standalone_navigation(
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
    requests = []
    page_bytes = b""

    def arrival(phase: str) -> bytes:
        return (
            '<!doctype html><meta charset="utf-8"><script>'
            'parent.postMessage({type:"navigation-test",phase:'
            + json.dumps(phase)
            + '}, "*")</script>'
        ).encode("utf-8")

    class Handler(BaseHTTPRequestHandler):
        def respond(self, status, data):
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            path = urlsplit(self.path).path
            requests.append(("GET", path))

            if path == "/probe.html":
                self.respond(200, page_bytes)
            elif path == "/diagnostic/self":
                self.respond(200, arrival("self-arrived"))
            else:
                self.respond(404, b"not found")

        def do_POST(self):
            path = urlsplit(self.path).path
            length = int(self.headers.get("Content-Length", "0"))

            if length > 1024:
                self.respond(413, b"too large")
                return

            data = self.rfile.read(length).decode(
                "utf-8", errors="replace"
            )
            requests.append(("POST", path, data))

            if path == "/control/form":
                self.respond(200, arrival("form-arrived"))
            else:
                self.respond(404, b"not found")

        def log_message(self, format, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        base = f"http://127.0.0.1:{server.server_port}"

        payload = json.dumps([{
            "type": "text",
            "text": "Navigation isolation ready",
        }]).replace("<", "\\u003c")

        assert "</script" not in bundle.lower()
        assert "</script" not in RESTRICTED_PROBE.lower()

        restricted = (
            '<!doctype html><html><head><meta charset="utf-8">'
            + policy_meta(restricted_policy(bundle, RESTRICTED_PROBE))
            + f"<style>html {{ color-scheme: {scheme}; }}</style>"
            + f'</head><body data-base="{base}">'
            + '<div id="hb-standalone-root"></div>'
            + '<script type="application/json" id="hb-standalone-data">'
            + payload
            + "</script><script>" + bundle + "</script>"
            + "<script>" + RESTRICTED_PROBE + "</script></body></html>"
        )

        control = (
            '<!doctype html><meta charset="utf-8">'
            f'<form method="POST" action="{base}/control/form">'
            '<input name="probe" value="synthetic"></form>'
            '<script>document.forms[0].submit()</script>'
        )

        diagnostic_script = (
            "location.replace("
            + json.dumps(base + "/diagnostic/self")
            + ");"
        )

        diagnostic = (
            '<!doctype html><meta charset="utf-8">'
            + policy_meta(restricted_policy(diagnostic_script))
            + "<script>" + diagnostic_script + "</script>"
        )

        page = (
            '<!doctype html><html><head><meta charset="utf-8"></head>'
            '<body style="margin:0">'
            '<span id="parent-marker" hidden>Trusted parent</span>'
            '<pre id="probe-progress">Starting</pre>'
            '<pre id="probe-result">pending</pre><script>'
            + PARENT_PROBE
            + '</script><iframe id="control-frame" hidden '
            'sandbox="allow-scripts allow-forms" srcdoc="'
            + html.escape(control, quote=True)
            + '"></iframe><iframe id="diagnostic-frame" hidden '
            'sandbox="allow-scripts" srcdoc="'
            + html.escape(diagnostic, quote=True)
            + '"></iframe><iframe id="board-frame" sandbox="allow-scripts" '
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

        final_results = []

        def activate(cdp):
            initial = json.loads(cdp.js(
                'document.getElementById("probe-result").textContent'
            ))

            assert initial["phase"] == "ready", initial

            coordinates = json.loads(cdp.js("""
                JSON.stringify((() => {
                  const frame = document.getElementById("board-frame");
                  frame.scrollIntoView({block:"start"});

                  const rect = frame.getBoundingClientRect();
                  const x = rect.left + 88;
                  const y = rect.top + 24;

                  return {
                    x, y,
                    hitsFrame: document.elementFromPoint(x, y) === frame,
                  };
                })())
            """))

            assert coordinates["hitsFrame"], coordinates

            x, y = coordinates["x"], coordinates["y"]

            def click():
                cdp.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)
                for kind in ("mousePressed", "mouseReleased"):
                    cdp.call(
                        "Input.dispatchMouseEvent",
                        type=kind,
                        x=x, y=y, button="left", clickCount=1,
                    )

            # On a busy machine Chrome can lose a click sent to a frame it has just loaded, so it is sent again until
            # the frame answers. The button takes only the first one that arrives.
            click()
            deadline = time.monotonic() + 10
            next_click = time.monotonic() + 2

            while time.monotonic() < deadline:
                result = json.loads(cdp.js(
                    'document.getElementById("probe-result").textContent'
                ))

                if result.get("phase") == "complete":
                    # Give the independent diagnostic time to report.
                    time.sleep(0.5)

                    final_results.append(json.loads(cdp.js(
                        'document.getElementById("probe-result").textContent'
                    )))
                    return

                assert "error" not in result, result
                if time.monotonic() >= next_click:
                    click()
                    next_click = time.monotonic() + 2
                time.sleep(0.1)

            pytest.fail("Navigation probe did not finish")

        try:
            run_responsive_probe(
                chrome,
                HttpProbePage(base + "/probe.html"),
                tmp_path,
                after_probe=activate,
            )
        finally:
            server.shutdown()
            thread.join(timeout=5)

        assert not thread.is_alive()

    assert final_results
    result = final_results[0]

    print(
        f"\nNAVIGATION {width}x{height} {scheme}: "
        + json.dumps(result, sort_keys=True)
    )
    print("HTTP REQUESTS: " + json.dumps(requests))

    assert result["parentIntact"]
    assert result["parentLocation"] == "/probe.html"
    assert result["restrictedSandbox"] == "allow-scripts"

    restricted_result = result["results"]["restricted-complete"]

    assert all(restricted_result["checks"].values()), restricted_result
    assert restricted_result["outcomes"]["topNavigation"] == "SecurityError"
    assert restricted_result["outcomes"]["popup"] in ("blocked", "SecurityError")
    assert restricted_result["outcomes"]["form"] in ("attempted", "SecurityError")

    # Positive control proves the synthetic form can reach the server.
    assert ("POST", "/control/form", "probe=synthetic") in requests
    assert "form-arrived" in result["results"]

    assert not any(
        request[1].startswith("/blocked/")
        for request in requests
    ), requests

    # Deliberately DO NOT count self-navigation as a security pass.
    # Record both request receipt and destination execution for review.
    self_requested = ("GET", "/diagnostic/self") in requests
    self_executed = "self-arrived" in result["results"]

    print("SELF NAVIGATION DIAGNOSTIC: " + json.dumps({
        "requestReachedServer": self_requested,
        "destinationExecuted": self_executed,
        "hostEnforcementRequired": True,
    }))
