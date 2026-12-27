"""Verify network restrictions with reachable loopback resources.

The control and restricted frames both have opaque origins.
Only the restricted frame receives the GenUI fixture CSP.
All messages and HTTP resources are synthetic test instrumentation.
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import shutil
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


# A valid, self-contained one-pixel GIF.
PIXEL = base64.b64decode(
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
)


class HttpProbePage:
    """Supply an HTTP URL to the existing browser harness."""

    def __init__(self, url: str):
        self.url = url

    def as_uri(self) -> str:
        return self.url


NETWORK_PROBE = """
(async () => {
  const mode = document.body.dataset.mode;
  const base = document.body.dataset.base;
  const violations = [];
  const checks = {};

  const report = result => {
    parent.postMessage({
      type: "standalone-network-test",
      mode,
      result,
    }, "*");
  };

  document.addEventListener("securitypolicyviolation", event => {
    violations.push({
      directive: event.effectiveDirective,
      uri: event.blockedURI,
      disposition: event.disposition,
    });
  });

  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  const waitFor = async (label, condition) => {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await pause(50);
    }
    throw new Error("Timed out: " + label);
  };

  const blocked = operation => {
    try {
      operation();
      return false;
    } catch (error) {
      return error.name === "SecurityError";
    }
  };

  const bounded = promise => Promise.race([
    promise,
    pause(3000).then(() => "timeout"),
  ]);

  const target = name => `${base}/${mode}/${name}`;

  const loadElement = (element, name, destination) =>
    bounded(new Promise(resolve => {
      element.onload = () => resolve("loaded");
      element.onerror = () => resolve("error");

      if (element.tagName === "LINK") {
        element.href = target(name);
      } else {
        element.src = target(name);
      }

      destination.append(element);
    }));

  try {
    checks.opaqueOrigin = self.origin === "null";

    checks.cookieReadBlocked = blocked(() => document.cookie);

    checks.cookieWriteBlocked = blocked(() => {
      document.cookie = "hb_child_probe=synthetic";
    });

    if (mode === "blocked") {
      const root = document.getElementById("hb-standalone-root");

      await waitFor("compiled renderer", () =>
        root.querySelector(".hb-blocks") &&
        root.textContent.includes("HTTP isolation ready")
      );

      // Give any unexpected renderer resource loads time to appear.
      await pause(250);

      checks.rendererLabelsRetained = [
        "Restricted reference",
        "Restricted photo",
        "Restricted citation",
        "Restricted button",
      ].every(label => root.textContent.includes(label));

      checks.rendererNoResources = !root.querySelector(
        "img, a[href], [download], iframe, object, embed, script, link"
      );

      checks.rendererNoFailures =
        !root.querySelector(".hb-block-failed");

      checks.rendererNoCspViolations = violations.length === 0;
    }

    const outcomes = {};

    outcomes.fetch = await bounded(
      fetch(target("fetch"), {
        credentials: "omit",
        mode: "cors",
      }).then(response =>
        response.ok ? "loaded" : "http-error"
      ).catch(() => "error")
    );

    outcomes.xhr = await bounded(new Promise(resolve => {
      const xhr = new XMLHttpRequest();

      xhr.onload = () =>
        resolve(xhr.status === 200 ? "loaded" : "http-error");

      xhr.onerror = () => resolve("error");
      xhr.ontimeout = () => resolve("timeout");

      try {
        xhr.open("GET", target("xhr"));
        xhr.timeout = 2500;
        xhr.send();
      } catch (error) {
        resolve("error");
      }
    }));

    outcomes.image = await loadElement(
      new Image(),
      "image.gif",
      document.body
    );

    outcomes.script = await loadElement(
      document.createElement("script"),
      "script.js",
      document.head
    );

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";

    outcomes.stylesheet = await loadElement(
      stylesheet,
      "style.css",
      document.head
    );

    // Require actual message delivery, not just construction.
    let socket;

    try {
      outcomes.websocket = await bounded(new Promise(resolve => {
        try {
          const url = target("socket").replace(/^http:/, "ws:");
          socket = new WebSocket(url);

          socket.onmessage = event => resolve(
            event.data === "reachable"
              ? "loaded" : "unexpected-message"
          );

          socket.onerror = () => resolve("error");
          socket.onclose = () => resolve("closed");
        } catch (error) {
          resolve("error");
        }
      }));
    } finally {
      socket?.close();
    }

    let events;

    try {
      outcomes.eventsource = await bounded(new Promise(resolve => {
        try {
          events = new EventSource(target("events"));

          events.onmessage = event => resolve(
            event.data === "reachable"
              ? "loaded" : "unexpected-message"
          );

          events.onerror = () => resolve("error");
        } catch (error) {
          resolve("error");
        }
      }));
    } finally {
      events?.close();
    }

    if (mode === "blocked") {
      await waitFor("CSP enforcement reports", () =>
        violations.length >= 7
      );
    }

    await pause(100);

    report({
      checks,
      outcomes,
      violations,
      scriptExecuted: globalThis.hbNetworkScript === true,
      stylesheetApplied:
        getComputedStyle(document.documentElement)
          .getPropertyValue("--hb-network-probe").trim()
          === "loaded",
    });
  } catch (error) {
    report({
      error: String(error),
      stack: error.stack,
      checks,
      violations,
    });
  }
})();
"""


PARENT_PROBE = """
(() => {
  const results = {};

  document.cookie = "hb_parent_probe=synthetic; Path=/; SameSite=Lax";
  localStorage.setItem("hb-parent-test", "local");
  sessionStorage.setItem("hb-parent-test", "session");

  window.addEventListener("message", event => {
    if (event.origin !== "null") return;
    if (event.data?.type !== "standalone-network-test") return;

    const mode = event.data.mode;

    if (mode !== "control" && mode !== "blocked") return;

    const frame = document.getElementById(mode + "-frame");

    if (!frame || event.source !== frame.contentWindow) return;

    results[mode] = {
      origin: event.origin,
      sandbox: frame.getAttribute("sandbox"),
      contentDocumentBlocked: frame.contentDocument === null,
      result: event.data.result,
    };

    document.getElementById("probe-progress").textContent =
      "Received: " + Object.keys(results).join(", ");

    if (!results.control || !results.blocked) return;

    document.getElementById("probe-result").textContent =
      JSON.stringify({
        ...results,
        parent: {
          httpOrigin: location.protocol === "http:",
          cookieReadable:
            document.cookie.includes("hb_parent_probe=synthetic"),
          noChildCookie:
            !document.cookie.includes("hb_child_probe="),
          localStorageReadable:
            localStorage.getItem("hb-parent-test") === "local",
          sessionStorageReadable:
            sessionStorage.getItem("hb-parent-test") === "session",
        },
      });
  });
})();
"""


def child_page(base: str, mode: str, bundle: str, scheme: str) -> str:
    head = '<!doctype html><html><head><meta charset="utf-8">'

    if mode == "blocked":
        policy = (
            "default-src 'none'; "
            f"script-src {script_hash(bundle)} {script_hash(NETWORK_PROBE)}; "
            "style-src 'unsafe-inline'; "
            "connect-src 'none'; img-src data:; "
            "object-src 'none'; frame-src 'none'; "
            "worker-src 'none'; base-uri 'none'; form-action 'none'"
        )

        head += (
            '<meta http-equiv="Content-Security-Policy" content="'
            + html.escape(policy, quote=True)
            + '">'
        )

    head += (
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        + f"<style>html {{ color-scheme: {scheme}; }}</style>"
    )

    body = (
        f'</head><body data-mode="{mode}" '
        + f'data-base="{html.escape(base, quote=True)}">'
        + '<div id="hb-standalone-root"></div>'
    )

    if mode == "blocked":
        # The readers require HTTPS for external links and photos.
        # Use loopback-only sentinel URLs, never a third-party server.
        # Actual network reachability is tested separately below with HTTP.
        resource = base.replace("http://", "https://", 1) + "/render"

        data = [
            {"type": "text", "text": "HTTP isolation ready"},
            {
                "type": "link",
                "text": "Restricted reference",
                "url": resource + "/reference",
            },
            {
                "type": "image",
                "caption": "Restricted photo",
                "url": resource + "/photo",
            },
            {
                "type": "source",
                "text": "Restricted citation",
                "url": resource + "/citation",
            },
            {
                "type": "button",
                "label": "Restricted button",
                "url": resource + "/button",
            },
        ]

        payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")

        assert json.loads(payload) == data
        assert "</script" not in payload.lower()

        body += (
            '<script type="application/json" id="hb-standalone-data">'
            + payload
            + "</script>"
        )

    # Register the CSP listener before executing the compiled renderer.
    body += "<script>" + NETWORK_PROBE + "</script>"

    if mode == "blocked":
        body += "<script>" + bundle + "</script>"

    return head + body + "</body></html>"


@pytest.mark.parametrize(
    ("width", "height", "scheme"),
    [
        (1100, 900, "light"),
        (375, 300, "dark"),
    ],
    ids=["desktop-light", "phone-dark"],
)
def test_compiled_standalone_http_isolation(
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
    assert "</script" not in NETWORK_PROBE.lower()

    requests = []
    page_bytes = b""

    resources = {
        "fetch": ("text/plain", b"reachable"),
        "xhr": ("text/plain", b"reachable"),
        "events": ("text/event-stream", b"data: reachable\n\n"),
        "image.gif": ("image/gif", PIXEL),
        "script.js": (
            "application/javascript",
            b"globalThis.hbNetworkScript = true;",
        ),
        "style.css": (
            "text/css",
            b":root { --hb-network-probe: loaded; }",
        ),
    }

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            requests.append(path)

            if path in ("/control/socket", "/blocked/socket"):
                # Minimal synthetic RFC 6455 handshake and text frame.
                # No general WebSocket server or backend access.
                key = self.headers.get("Sec-WebSocket-Key")

                if not key or self.headers.get("Upgrade", "").lower() != "websocket":
                    self.send_error(400)
                    return

                accept = base64.b64encode(hashlib.sha1(
                    (
                        key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
                    ).encode("ascii")
                ).digest()).decode("ascii")

                self.protocol_version = "HTTP/1.1"
                self.send_response(101)
                self.send_header("Upgrade", "websocket")
                self.send_header("Connection", "Upgrade")
                self.send_header("Sec-WebSocket-Accept", accept)
                self.end_headers()

                message = b"reachable"
                self.wfile.write(
                    bytes([0x81, len(message)]) + message
                    + b"\x88\x02\x03\xe8"
                )
                self.wfile.flush()
                self.close_connection = True
                return

            if path == "/probe.html":
                content_type, data = "text/html; charset=utf-8", page_bytes
                status = 200
            elif path.startswith(("/control/", "/blocked/")):
                name = path.rsplit("/", 1)[-1]
                content_type, data = resources.get(
                    name, ("text/plain", b"not found")
                )
                status = 200 if name in resources else 404
            else:
                content_type, data = "text/plain", b"not found"
                status = 404

            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")

            # Deliberately permit CORS for these synthetic resources.
            # The positive control must prove that they are reachable.
            self.send_header("Access-Control-Allow-Origin", "*")

            self.end_headers()
            self.wfile.write(data)

        def log_message(self, format, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        base = f"http://127.0.0.1:{server.server_port}"

        control = child_page(base, "control", bundle, scheme)
        restricted = child_page(base, "blocked", bundle, scheme)

        page = (
            '<!doctype html><html><head><meta charset="utf-8"></head>'
            '<body style="margin:0">'
            '<pre id="probe-progress">Waiting for HTTP probes</pre>'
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
            raw = run_responsive_probe(
                chrome,
                HttpProbePage(base + "/probe.html"),
                tmp_path,
            )
            result = json.loads(raw)
        finally:
            server.shutdown()
            thread.join(timeout=5)

        assert not thread.is_alive()

    print(
        f"\nHTTP SANDBOX {width}x{height} {scheme}: "
        + json.dumps(result, sort_keys=True)
    )

    print("HTTP REQUESTS: " + json.dumps(requests, sort_keys=True))

    assert all(result["parent"].values()), result["parent"]

    for mode in ("control", "blocked"):
        frame = result[mode]

        assert frame["origin"] == "null"
        assert frame["sandbox"] == "allow-scripts"
        assert frame["contentDocumentBlocked"]

        probe = frame["result"]

        assert "error" not in probe, probe
        assert all(probe["checks"].values()), probe

    control = result["control"]["result"]
    blocked = result["blocked"]["result"]

    expected = {
        "fetch", "xhr", "image", "script", "stylesheet",
        "websocket", "eventsource",
    }

    assert set(control["outcomes"]) == expected
    assert set(blocked["outcomes"]) == expected

    assert all(
        value == "loaded" for value in control["outcomes"].values()
    ), control

    assert all(
        value == "error" for value in blocked["outcomes"].values()
    ), blocked

    assert control["scriptExecuted"]
    assert control["stylesheetApplied"]
    assert not control["violations"]

    assert not blocked["scriptExecuted"]
    assert not blocked["stylesheetApplied"]

    directives = [
        violation["directive"]
        for violation in blocked["violations"]
    ]

    assert directives.count("connect-src") >= 4, directives
    assert "img-src" in directives, directives

    assert any(
        directive.startswith("script-src") for directive in directives
    ), directives

    assert any(
        directive.startswith("style-src") for directive in directives
    ), directives

    assert all(
        violation["disposition"] == "enforce"
        for violation in blocked["violations"]
    ), blocked["violations"]

    # Independent server-side evidence: all seven control resources
    # must be reachable, while no restricted resource reaches the server.
    for name in resources:
        assert "/control/" + name in requests, requests

    assert "/control/socket" in requests, requests

    assert not any(
        path.startswith(("/blocked/", "/render/"))
        for path in requests
    ), requests
