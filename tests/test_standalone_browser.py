"""Exercise the actual standalone bundle with trusted local fixtures.

No Hermes backend, host bridge or production board data is required.
The restrictive fixture CSP is not the final host sandbox.
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


@pytest.fixture(scope="module")
def standalone_bundle(tmp_path_factory: pytest.TempPathFactory) -> bytes:
    if not shutil.which("node"):
        pytest.skip("Node.js unavailable")
    if not (WEB / "node_modules" / "esbuild").is_dir():
        pytest.skip("standalone frontend dependencies unavailable")

    directory = tmp_path_factory.mktemp("standalone-build")
    outputs = []

    for name in ("first.js", "second.js"):
        output = directory / name
        subprocess.run(
            ["node", "build-standalone.mjs", str(output)],
            cwd=WEB,
            check=True,
            capture_output=True,
            text=True,
            timeout=60,
        )
        outputs.append(output.read_bytes())

    assert outputs[0] == outputs[1], "Standalone builds differ"
    return outputs[0]


def test_standalone_bundle_reproducible(standalone_bundle: bytes):
    assert standalone_bundle
    assert len(standalone_bundle) < 4_000_000
    assert b"</script" not in standalone_bundle.lower()


def script_hash(script: str) -> str:
    digest = hashlib.sha256(script.encode("utf-8")).digest()
    return "'sha256-" + base64.b64encode(digest).decode("ascii") + "'"


PROBE = """
(() => {
  let tick = null;
  let before = null;
  let section = null;
  let phase = 0;

  const timer = setInterval(() => {
    const root = document.getElementById("hb-standalone-root");

    if (phase === 0) {
      tick = root.querySelector('[role="checkbox"]');
      section = [...root.querySelectorAll("button")]
        .find(button => button.textContent.includes("Getting there"));

      if (!tick || !section || !root.querySelector(".hb-widget")) return;

      before = tick.getAttribute("aria-checked");
      tick.click();
      section.click();
      phase = 1;
      return;
    }

    const current = tick.getAttribute("aria-checked");

    if (current === before) return;
    if (!root.textContent.includes("Fly to Coimbatore")) return;

    const result = {
      text: root.querySelector("strong")?.textContent === "ready",
      timeline: root.textContent.includes("Fushimi Inari"),
      chart: !!root.querySelector(".hb-chart"),
      widget: !!root.querySelector(".hb-widget"),
      checklist: current !== before,
      section: true,
      styles: !!document.getElementById("hb-standalone-styles")?.sheet,
      markupAsText: root.textContent.includes("<img src=x"),
      noMarkupElement: !root.querySelector('img[src="x"]'),
      noBlockFailure: !root.querySelector(".hb-block-failed"),
    };

    document.getElementById("probe-result").textContent =
      JSON.stringify(result);
    clearInterval(timer);
  }, 25);
})();
"""


def test_compiled_standalone_draws_and_interacts(
    standalone_bundle: bytes,
    tmp_path: Path,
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

    catalog = json.loads(
        (ROOT / "core" / "catalog.json").read_text(encoding="utf-8")
    )
    examples = {
        item["kind"]: item["example"]
        for item in catalog["blocks"]
    }

    data = [
        {"type": "text", "text": "Standalone browser **ready**"},
        {"type": "text", "text": "<img src=x onerror=alert(1)>"},
        examples["timeline"],
        examples["chart"],
        examples["checklist"],
        examples["section"],
        examples["widget"],
    ]

    # Escape HTML-sensitive characters before embedding JSON in
    # the fixture's non-executable script element.
    payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")

    bundle = standalone_bundle.decode("utf-8")
    policy = (
        "default-src 'none'; "
        f"script-src {script_hash(bundle)} {script_hash(PROBE)}; "
        "style-src 'unsafe-inline'; "
        "connect-src 'none'; img-src data:; "
        "object-src 'none'; frame-src 'none'; "
        "worker-src 'none'; base-uri 'none'; form-action 'none'"
    )

    page = tmp_path / "standalone.html"

    page.write_text(
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="'
        + html.escape(policy, quote=True)
        + '"><meta name="viewport" content="width=device-width, initial-scale=1">'
        '</head><body><div id="hb-standalone-root"></div>'
        '<pre id="probe-result">pending</pre>'
        '<script type="application/json" id="hb-standalone-data">'
        + payload
        + "</script><script>"
        + bundle
        + "</script><script>"
        + PROBE
        + "</script></body></html>",
        encoding="utf-8",
    )

    completed = subprocess.run(
        [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-background-networking",
            "--disable-extensions",
            "--disable-sync",
            "--window-size=1100,1000",
            "--virtual-time-budget=5000",
            f"--user-data-dir={tmp_path / 'chrome-profile'}",
            "--dump-dom",
            page.as_uri(),
        ],
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert completed.returncode == 0, completed.stderr

    match = re.search(
        r'<pre id="probe-result">(.*?)</pre>',
        completed.stdout,
        flags=re.DOTALL,
    )
    assert match is not None, "Browser probe output missing"

    result = html.unescape(match.group(1))
    assert result != "pending", (
        "Standalone browser probe did not complete:\n"
        + completed.stderr[-4000:]
    )

    checks = json.loads(result)
    assert all(checks.values()), checks


# Measure the actual compiled renderer's theme, not merely its
# CSS variable declarations. Canvas resolves mixed CSS colors
# onto their real background before contrast is calculated.
THEME_PROBE = """
(() => {
  const timer = setInterval(() => {
    const root = document.documentElement;
    const board = document.querySelector(".hb-blocks");

    if (!root.classList.contains("hb-standalone-page") || !board) return;

    const tick = board.querySelector('[role="checkbox"]');
    if (!tick || !board.querySelector(".hb-chart")) return;

    const sample = document.createElement("span");
    sample.style.display = "none";
    board.append(sample);

    const resolve = name => {
      sample.style.color = `var(${name})`;
      return getComputedStyle(sample).color;
    };

    const colors = {
      ink: resolve("--hb-ink"),
      muted: resolve("--hb-muted"),
      accent: resolve("--hb-accent"),
      border: resolve("--hb-line"),
      card: resolve("--hb-card"),
      surface: resolve("--hb-surface"),
      onAccent: resolve("--hb-on-accent"),
    };

    sample.remove();

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");

    const pixel = (...layers) => {
      ctx.clearRect(0, 0, 1, 1);
      for (const color of layers) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
      }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };

    const luminance = rgb => {
      const linear = rgb.map(value => {
        const v = value / 255;
        return v <= 0.04045
          ? v / 12.92
          : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return linear[0] * 0.2126
        + linear[1] * 0.7152
        + linear[2] * 0.0722;
    };

    const contrast = (a, b) => {
      const x = luminance(a);
      const y = luminance(b);
      return (Math.max(x, y) + 0.05)
        / (Math.min(x, y) + 0.05);
    };

    const background = getComputedStyle(root).backgroundColor;
    const surface = pixel(background);
    const card = pixel(background, colors.card);

    const result = {
      dark: root.classList.contains("dark"),
      systemDark: matchMedia("(prefers-color-scheme: dark)").matches,
      colors,
      foreground: pixel(colors.ink),
      background: surface,
      accent: pixel(colors.accent),
      muted: pixel(background, colors.muted),
      border: pixel(background, colors.border),
      card,
      textContrast: contrast(
        pixel(background, colors.ink), surface
      ),
      mutedContrast: contrast(
        pixel(background, colors.card, colors.muted), card
      ),
      accentContrast: contrast(
        pixel(colors.accent, colors.onAccent),
        pixel(colors.accent)
      ),
      contrastColorSupported: CSS.supports(
        "color", "contrast-color(red)"
      ),
    };

    const initial = tick.getAttribute("aria-checked");
    tick.click();

    setTimeout(() => {
      result.interactive =
        tick.getAttribute("aria-checked") !== initial;
      document.getElementById("probe-result").textContent =
        JSON.stringify(result);
    }, 50);

    clearInterval(timer);
  }, 25);
})();
"""


@pytest.mark.parametrize(
    ("case", "host_css", "force_dark"),
    [
        ("automatic", "", False),
        ("automatic-dark", "", True),
        ("explicit-light", "color-scheme: light;", True),
        ("explicit-dark", "color-scheme: dark;", False),
        (
            "legacy-host",
            "color-scheme: light;"
            "--foreground: #203040;"
            "--background: #ffffff;"
            "--muted-foreground: #506070;"
            "--accent: #2456a6;"
            "--border: #8090a0;"
            "--card: #f0f2f4;",
            False,
        ),
        (
            "modern-host",
            "color-scheme: dark;"
            "--foreground: #eeeeee;"
            "--background: #111111;"
            "--muted-foreground: #555555;"
            "--accent: #ff0000;"
            "--border: #333333;"
            "--card: #222222;"
            "--ui-text-tertiary: #b0b0b0;"
            "--ui-accent: #a0d8ff;"
            "--ui-stroke-tertiary: #707070;"
            "--ui-bg-card: #292929;"
            "--dt-midground-foreground: #000000;",
            False,
        ),
    ],
)
def test_compiled_standalone_theme(
    standalone_bundle: bytes,
    tmp_path: Path,
    case: str,
    host_css: str,
    force_dark: bool,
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

    catalog = json.loads(
        (ROOT / "core" / "catalog.json").read_text(encoding="utf-8")
    )

    examples = {
        item["kind"]: item["example"]
        for item in catalog["blocks"]
    }

    data = [
        {"type": "text", "text": "Theme validation"},
        examples["checklist"],
        examples["chart"],
    ]

    payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")
    bundle = standalone_bundle.decode("utf-8")

    policy = (
        "default-src 'none'; "
        f"script-src {script_hash(bundle)} {script_hash(THEME_PROBE)}; "
        "style-src 'unsafe-inline'; "
        "connect-src 'none'; img-src data:; "
        "object-src 'none'; frame-src 'none'; "
        "worker-src 'none'; base-uri 'none'; form-action 'none'"
    )

    page = tmp_path / "theme.html"
    page.write_text(
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="'
        + html.escape(policy, quote=True)
        + '"><meta name="viewport" content="width=device-width, initial-scale=1">'
        + "<style>html {" + host_css + "}</style>"
        + '</head><body><div id="hb-standalone-root"></div>'
        '<pre id="probe-result">pending</pre>'
        '<script type="application/json" id="hb-standalone-data">'
        + payload
        + "</script><script>"
        + bundle
        + "</script><script>"
        + THEME_PROBE
        + "</script></body></html>",
        encoding="utf-8",
    )

    command = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        "--disable-extensions",
        "--disable-sync",
        "--window-size=1100,1000",
        "--virtual-time-budget=5000",
        f"--user-data-dir={tmp_path / 'chrome-profile'}",
        "--dump-dom",
    ]

    if force_dark:
        command.append("--force-dark-mode")

    completed = subprocess.run(
        [*command, page.as_uri()],
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert completed.returncode == 0, completed.stderr

    match = re.search(
        r'<pre id="probe-result">(.*?)</pre>',
        completed.stdout,
        flags=re.DOTALL,
    )

    assert match is not None, "Theme probe output missing"

    raw = html.unescape(match.group(1))
    assert raw != "pending", completed.stderr[-4000:]

    result = json.loads(raw)

    print(f"\nTHEME {case}: {json.dumps(result, sort_keys=True)}")

    if force_dark:
        assert result["systemDark"], "Forced dark preference was not applied"

    if case.startswith("automatic"):
        assert result["dark"] == result["systemDark"]
    else:
        assert result["dark"] == (case in ("explicit-dark", "modern-host"))

    if case == "legacy-host":
        assert result["foreground"] == [32, 48, 64]
        assert result["background"] == [255, 255, 255]
        assert result["muted"] == [80, 96, 112]
        assert result["accent"] == [36, 86, 166]
        assert result["border"] == [128, 144, 160]
        assert result["card"] == [240, 242, 244]
    elif case == "modern-host":
        assert result["foreground"] == [238, 238, 238]
        assert result["background"] == [17, 17, 17]
        assert result["muted"] == [176, 176, 176]
        assert result["accent"] == [160, 216, 255]
        assert result["border"] == [112, 112, 112]
        assert result["card"] == [41, 41, 41]
    elif result["dark"]:
        assert result["foreground"] == [230, 237, 243]
        assert result["background"] == [13, 17, 23]
    else:
        assert result["foreground"] == [31, 35, 40]
        assert result["background"] == [255, 255, 255]

    assert result["interactive"]
    assert result["textContrast"] >= 4.5
    assert result["accentContrast"] >= 4.5
    assert result["mutedContrast"] >= 4.5


# Test the production bundle as shipped, and a second entry that
# records the internal height callback without adding a production
# global or prematurely defining a host bridge protocol.

def run_responsive_probe(chrome: str, page: Path, tmp_path: Path, after_probe=None) -> str:
    """Wait for actual browser rendering cycles, without virtual time."""
    import time

    from test_export_chrome import CDP, _devtools_port, _page_socket

    profile = tmp_path / "chrome-profile"
    profile.mkdir()

    browser_log = tmp_path / "chrome.log"
    raw = "pending"
    details = "Browser probe not yet started"
    cdp = None

    with browser_log.open("w", encoding="utf-8") as log:
        proc = subprocess.Popen(
            [
                chrome,
                "--headless=new",
                "--disable-gpu",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-background-networking",
                "--disable-extensions",
                "--disable-sync",
                "--hide-scrollbars",
                "--window-size=1400,1400",
                "--remote-debugging-port=0",
                "--remote-debugging-address=127.0.0.1",
                f"--user-data-dir={profile}",
                page.as_uri(),
            ],
            stdout=log,
            stderr=subprocess.STDOUT,
        )

        try:
            port = _devtools_port(profile)
            cdp = CDP(*_page_socket(port))

            deadline = time.monotonic() + 25

            while time.monotonic() < deadline:
                assert proc.poll() is None, "Chrome exited before probe completed"

                state = json.loads(cdp.js(
                    "JSON.stringify({"
                    "result: document.getElementById('probe-result')?.textContent,"
                    "progress: document.getElementById('probe-progress')?.textContent"
                    "})"
                ))

                raw = state.get("result") or "pending"
                details = state.get("progress") or details

                if raw != "pending":
                    if after_probe is not None and "error" not in json.loads(raw):
                        after_probe(cdp)
                    break

                time.sleep(0.1)
        finally:
            try:
                if cdp is not None:
                    cdp.close()
            finally:
                if proc.poll() is None:
                    proc.terminate()

                try:
                    proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=10)

    print("\\nRESPONSIVE PROGRESS: " + details)

    assert raw != "pending", (
        "Real-time responsive probe stalled:\\n" + details
        + "\\nBrowser log:\\n"
        + browser_log.read_text(encoding="utf-8", errors="replace")[-4000:]
    )

    return raw


HEIGHT_DRIVER = """
import { mountStandalonePage } from "./src/standalone/mount";

const reports = [];

window.addEventListener("error", event => {
  document.documentElement.dataset.driverError =
    event.message;
});

window.addEventListener("unhandledrejection", event => {
  document.documentElement.dataset.driverError =
    String(event.reason);
});

document.documentElement.dataset.driverStarted = "true";

mountStandalonePage(document, height => {
  reports.push(height);
  document.documentElement.dataset.heightReports =
    JSON.stringify(reports);
});
"""


RESPONSIVE_PROBE = """
(() => {
  const frame = document.getElementById("board-frame");
  const output = document.getElementById("probe-result");

  const snapshots = {};
  const progress = document.getElementById("probe-progress");

  const diagnostic = details => {
    progress.textContent = JSON.stringify({
      ...details,
      completedSteps: snapshots,
    });
  };

  const steps = [
    ["wideClosed", 1100, 1200, false],
    ["wideOpen", 1100, 1200, true],
    ["wideClosedAgain", 1100, 1200, false],
    ["phone375", 375, 1200, false],
    ["phone375Open", 375, 1200, true],
    ["phone375Closed", 375, 1200, false],
    ["phone390", 390, 1200, false],
    ["phone390Short", 390, 300, false],
    ["wideReturn", 1100, 1200, false],
  ];

  let index = 0;
  let previous = "";
  let stable = 0;

  const timer = setInterval(() => {
    try {
      const doc = frame.contentDocument;
      const view = frame.contentWindow;

      if (!doc || !view) return;

      const root = doc.getElementById("hb-standalone-root");
      diagnostic({
        stage: "waiting-for-render",
        index,
        driverStarted: doc.documentElement.dataset.driverStarted,
        driverError: doc.documentElement.dataset.driverError,
        rootPresent: !!root,
        rootText: root?.textContent?.slice(0, 300),
        reports: doc.documentElement.dataset.heightReports,
      });

      if (!root || !root.querySelector(".hb-blocks")) return;
      if (!root.querySelector(".hb-widget")) return;
      if (!root.querySelector(".hb-chart")) return;

      const section = [...root.querySelectorAll("button")]
        .find(button => button.textContent.includes("Getting there"));

      if (!section) return;

      const [name, width, height, open] = steps[index];

      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;

      if (view.innerWidth !== width || view.innerHeight !== height) {
        stable = 0;
        return;
      }

      const isOpen = root.textContent.includes("Fly to Coimbatore");

      if (isOpen !== open) {
        section.click();
        stable = 0;
        previous = "";
        return;
      }

      const rect = root.getBoundingClientRect();

      const reports = JSON.parse(
        doc.documentElement.dataset.heightReports || "[]"
      );

      const naturalHeight = Math.ceil(rect.height);

      const snapshot = {
        viewportWidth: view.innerWidth,
        viewportHeight: view.innerHeight,
        rootWidth: rect.width,
        naturalHeight,
        horizontalExtent: Math.max(
          root.scrollWidth,
          doc.documentElement.scrollWidth
        ),
        open: isOpen,
        reports,
      };

      diagnostic({
        stage: name,
        index,
        expectedWidth: width,
        expectedHeight: height,
        snapshot,
        stable,
        driverError: doc.documentElement.dataset.driverError,
        observerAvailable: typeof view.ResizeObserver === "function",
      });

      // Wait for ResizeObserver to deliver the current measurement
      // before accepting a snapshot from the instrumented entry.
      if (
        document.body.dataset.observeHeight === "true" &&
        reports.at(-1) !== naturalHeight
      ) {
        stable = 0;
        return;
      }

      const fingerprint = JSON.stringify(snapshot);

      if (fingerprint !== previous) {
        previous = fingerprint;
        stable = 0;
        return;
      }

      if (++stable < 3) return;

      snapshots[name] = snapshot;

      index++;
      stable = 0;
      previous = "";

      if (index === steps.length) {
        output.textContent = JSON.stringify(snapshots);
        clearInterval(timer);
      }
    } catch (error) {
      output.textContent = JSON.stringify({
        error: String(error),
        completedSteps: snapshots,
      });
      clearInterval(timer);
    }
  }, 50);
})();
"""


@pytest.mark.parametrize(
    "with_height_callback",
    [False, True],
    ids=["production-bundle", "height-callback"],
)
def test_compiled_standalone_responsive(
    standalone_bundle: bytes,
    tmp_path: Path,
    with_height_callback: bool,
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

    if with_height_callback:
        driver = subprocess.run(
            [
                str(WEB / "node_modules" / ".bin" / "esbuild"),
                "--bundle",
                "--platform=browser",
                "--format=iife",
                "--jsx=automatic",
                "--target=es2022",
                "--loader=tsx",
                "--loader:.css=text",
                '--define:process.env.NODE_ENV="production"',
                "--minify",
                "--legal-comments=inline",
                "--log-level=warning",
            ],
            input=HEIGHT_DRIVER,
            capture_output=True,
            text=True,
            cwd=WEB,
            check=True,
            timeout=60,
        )
        bundle = driver.stdout
    else:
        bundle = standalone_bundle.decode("utf-8")

    assert "</script" not in bundle.lower()

    catalog = json.loads(
        (ROOT / "core" / "catalog.json").read_text(encoding="utf-8")
    )

    examples = {
        item["kind"]: item["example"]
        for item in catalog["blocks"]
    }

    data = [
        {
            "type": "text",
            "text": (
                "Responsive boards must wrap naturally as the available "
                "reading width changes. "
            ) * 12,
        },
        examples["section"],
        examples["timeline"],
        examples["chart"],
        examples["widget"],
        examples["checklist"],
    ]

    payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")

    policy = (
        "default-src 'none'; "
        f"script-src {script_hash(bundle)}; "
        "style-src 'unsafe-inline'; "
        "connect-src 'none'; img-src data:; "
        "object-src 'none'; frame-src 'none'; "
        "worker-src 'none'; base-uri 'none'; form-action 'none'"
    )

    child = (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="'
        + html.escape(policy, quote=True)
        + '"><meta name="viewport" content="width=device-width, initial-scale=1">'
        '</head><body><div id="hb-standalone-root"></div>'
        '<script type="application/json" id="hb-standalone-data">'
        + payload
        + "</script><script>"
        + bundle
        + "</script></body></html>"
    )

    # Same-origin fixture access is intentional for geometry
    # measurement. The opaque-origin security tests come separately.
    page = tmp_path / "probe.html"

    page.write_text(
        '<!doctype html><html><head><meta charset="utf-8"></head>'
        f'<body style="margin:0" data-observe-height="{str(with_height_callback).lower()}">'
        '<iframe id="board-frame" '
        'style="display:block;border:0;width:1100px;height:1200px" srcdoc="'
        + html.escape(child, quote=True)
        + '"></iframe><pre id="probe-progress">starting</pre>'
        '<pre id="probe-result">pending</pre><script>'
        + RESPONSIVE_PROBE
        + "</script></body></html>",
        encoding="utf-8",
    )

    raw = run_responsive_probe(chrome, page, tmp_path)

    result = json.loads(raw)

    print(
        f"\nRESPONSIVE callback={with_height_callback}: "
        + json.dumps(result, sort_keys=True)
    )

    assert "error" not in result, result

    assert len(result) == 9

    for name, state in result.items():
        assert state["naturalHeight"] > 0, name
        assert state["rootWidth"] <= state["viewportWidth"] + 1, name
        assert state["horizontalExtent"] <= state["viewportWidth"] + 1, name

        if with_height_callback:
            reports = state["reports"]

            assert reports
            assert reports[-1] == state["naturalHeight"], name
            assert all(
                before != after
                for before, after in zip(reports, reports[1:])
            ), name

    def height(name: str) -> int:
        return result[name]["naturalHeight"]

    assert height("wideOpen") > height("wideClosed")
    assert abs(height("wideClosedAgain") - height("wideClosed")) <= 1

    assert height("phone375") > height("wideClosed")
    assert height("phone375Open") > height("phone375")
    assert abs(height("phone375Closed") - height("phone375")) <= 1

    # Shortening only the host viewport must not shorten the board.
    assert abs(height("phone390Short") - height("phone390")) <= 1
    assert height("phone390Short") > 300

    assert abs(height("wideReturn") - height("wideClosed")) <= 1

    if with_height_callback:
        assert (
            result["phone390Short"]["reports"]
            == result["phone390"]["reports"]
        ), "Viewport-height-only resize produced a duplicate notification"




def verify_trusted_overlay(cdp):
    """Exercise the compiled chart using browser-generated input."""
    from test_export_chrome import wait_js

    doc = 'document.getElementById("board-frame").contentDocument'
    chart = f"""({doc}.querySelector('.hb-chart [role="img"][tabindex="0"]'))"""
    dialog = f'({doc}.querySelector(".hb-chart-detail"))'
    close = f'({doc}.querySelector(".hb-chart-detail .hb-overlay-close"))'
    root = f'({doc}.getElementById("hb-standalone-root"))'

    def key(name, code, number):
        cdp.call(
            "Input.dispatchKeyEvent",
            type="rawKeyDown",
            key=name,
            code=code,
            windowsVirtualKeyCode=number,
            nativeVirtualKeyCode=number,
        )
        cdp.call(
            "Input.dispatchKeyEvent",
            type="keyUp",
            key=name,
            code=code,
            windowsVirtualKeyCode=number,
            nativeVirtualKeyCode=number,
        )

    def coordinates_for(element):
        coordinates = json.loads(cdp.js(
            """JSON.stringify((() => {
                const frame = document.getElementById("board-frame");
                const doc = frame.contentDocument;
                const target = """ + element + """;
                const r = target.getBoundingClientRect();
                const f = frame.getBoundingClientRect();
                const x = r.left + r.width / 2;
                const y = r.top + r.height / 2;

                return {
                    x: f.left + x,
                    y: f.top + y,
                    visible: target.contains(doc.elementFromPoint(x, y))
                };
            })())"""
        ))

        assert coordinates["visible"], coordinates
        return coordinates["x"], coordinates["y"]

    def click_at(x, y):
        cdp.call(
            "Input.dispatchMouseEvent",
            type="mousePressed",
            x=x, y=y, button="left", clickCount=1,
        )
        cdp.call(
            "Input.dispatchMouseEvent",
            type="mouseReleased",
            x=x, y=y, button="left", clickCount=1,
        )

    def selected_datum():
        return wait_js(cdp, f"""(() => {{
            const d = {doc};
            const picked = d.querySelector(".hb-tip-on .hb-tip-title")?.textContent;
            return picked && d.querySelector(".hb-chart-at")?.textContent.includes(picked) && picked;
        }})()""")

    def settled_height():
        import time

        previous = None
        stable = 0
        deadline = time.monotonic() + 6
        while time.monotonic() < deadline:
            current = cdp.js(f"Math.ceil({root}.getBoundingClientRect().height)")
            stable = stable + 1 if current == previous else 0
            if stable >= 3:
                return current
            previous = current
            time.sleep(0.05)
        raise AssertionError("Board height did not settle")

    def same_datum(datum):
        assert cdp.js(f'{dialog}.querySelector(".hb-chart-detail-title").textContent') == datum

    cdp.js(f"{chart}.focus(); true")

    wait_js(cdp, f"{doc}.activeElement === {chart}")

    key("ArrowRight", "ArrowRight", 39)
    selected_datum()
    before = settled_height()
    datum = selected_datum()
    assert not cdp.js(f"!!{dialog}")
    key("Enter", "Enter", 13)

    wait_js(cdp, f"!!{dialog} && {doc}.activeElement === {close}")
    same_datum(datum)
    assert abs(settled_height() - before) <= 1

    print("TRUSTED: Keyboard opened chart dialog without changing natural height")

    key("Tab", "Tab", 9)

    assert cdp.js(f"{doc}.activeElement === {close}")

    key("Escape", "Escape", 27)

    wait_js(cdp, f"!{dialog} && {doc}.activeElement === {chart}")

    assert abs(settled_height() - before) <= 1
    print("TRUSTED: Tab containment, Escape and focus restoration passed")

    cdp.js(
        f'{chart}.scrollIntoView({{block:"center", inline:"nearest"}}); true'
    )

    # Move first: hovering the point can reflow the chart, shifting its center.
    # Recompute the hit-tested coordinates until stable before pressing.
    for _ in range(6):
        x, y = coordinates_for(chart)
        cdp.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)
        selected_datum()
        before = settled_height()
        datum = selected_datum()
        nx, ny = coordinates_for(chart)
        if abs(nx - x) <= 1 and abs(ny - y) <= 1:
            break
    else:
        raise AssertionError("Chart target did not settle after pointer selection")
    assert not cdp.js(f"!!{dialog}")
    click_at(x, y)

    wait_js(cdp, f"!!{dialog} && {doc}.activeElement === {close}")
    same_datum(datum)
    assert abs(settled_height() - before) <= 1

    print("TRUSTED: Pointer opened chart without changing natural height")

    x, y = coordinates_for(close)
    cdp.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)
    click_at(x, y)

    wait_js(cdp, f"!{dialog} && {doc}.activeElement === {chart}")

    assert abs(settled_height() - before) <= 1

    print("TRUSTED: Pointer dismissal and restored focus passed")


OVERLAY_PROBE = """
(async () => {
  const output = document.getElementById("probe-result");
  const progress = document.getElementById("probe-progress");
  const frame = document.getElementById("board-frame");

  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  const waitFor = async (label, condition) => {
    progress.textContent = label;

    for (let i = 0; i < 120; i++) {
      const value = condition();
      if (value) return value;
      await pause(50);
    }

    throw new Error("Timed out: " + label);
  };

  try {
    const chart = await waitFor("waiting for chart", () =>
      frame.contentDocument?.querySelector(
        '.hb-chart [role="img"][tabindex="0"]'
      )
    );

    const doc = frame.contentDocument;
    const view = frame.contentWindow;
    const root = doc.getElementById("hb-standalone-root");

    const key = (target, name, shift = false) => {
      const event = new view.KeyboardEvent("keydown", {
        key: name,
        shiftKey: shift,
        bubbles: true,
        cancelable: true,
      });

      target.dispatchEvent(event);
      return event.defaultPrevented;
    };

    const rect = element => {
      const r = element.getBoundingClientRect();
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
      };
    };

    const boardHeight = () =>
      Math.ceil(root.getBoundingClientRect().height);

    const dialog = () => doc.querySelector(".hb-chart-detail");

    // Selection can legitimately reflow the headline at narrow widths. Measure
    // the same selected datum on both sides of the overlay transition.
    const selectedDatum = () => doc.querySelector(".hb-tip-on .hb-tip-title")?.textContent;
    const headline = () => doc.querySelector(".hb-chart-at")?.textContent ?? "";
    const settledHeight = async () => {
      let previous = null;
      let stable = 0;
      for (let i = 0; i < 120; i++) {
        await new Promise(resolve => view.requestAnimationFrame(resolve));
        const current = boardHeight();
        stable = current === previous ? stable + 1 : 0;
        previous = current;
        if (stable >= 3) return current;
      }
      throw new Error("Board height did not settle");
    };

    const openWith = async activation => {
      chart.focus();
      const previousDatum = selectedDatum();
      key(chart, "ArrowRight");
      await waitFor("waiting for selected chart datum", () => {
        const picked = selectedDatum();
        return picked && picked !== previousDatum && headline().includes(picked);
      });
      const before = await settledHeight();
      const datum = selectedDatum();
      if (dialog()) throw new Error("Dialog opened during selection");
      const chartHeightBefore = rect(chart).height;
      key(chart, activation);

      const overlay = await waitFor("waiting for dialog", dialog);

      const close = overlay.querySelector(
        '[aria-label="Close chart details"]'
      );

      await waitFor(
        "waiting for dialog focus",
        () => close && doc.activeElement === close
      );

      if (overlay.querySelector(".hb-chart-detail-title")?.textContent !== datum) {
        throw new Error("Dialog changed the selected datum");
      }
      return {overlay, close, before, chartHeightBefore};
    };

    await doc.fonts.ready;
    const initial = await settledHeight();

    const first = await openWith("Enter");

    await waitFor("waiting for settled overlay geometry", () => {
      const r = rect(first.overlay);
      return Math.abs(r.x) <= 1 && Math.abs(r.y) <= 1;
    });

    const card = first.overlay.querySelector(
      ".hb-chart-detail-card"
    );

    const during = await settledHeight();
    const overlayRect = rect(first.overlay);
    const cardRect = rect(card);
    const closeRect = rect(first.close);

    const result = {
      viewport: {
        width: view.innerWidth,
        height: view.innerHeight,
      },
      initial,
      before: first.before,
      during,
      chartHeightBefore: first.chartHeightBefore,
      chartHeightDuring: rect(chart).height,
      overlay: overlayRect,
      card: cardRect,
      close: closeRect,
      chartPopupHint: chart.getAttribute("aria-haspopup"),
      dialogCount: doc.querySelectorAll(".hb-chart-detail").length,
      role: first.overlay.getAttribute("role"),
      modal: first.overlay.getAttribute("aria-modal"),
      datum: first.overlay.querySelector(
        ".hb-chart-detail-title"
      )?.textContent,
      rows: first.overlay.querySelectorAll(".hb-detail-row").length,
      focusOnClose: doc.activeElement === first.close,
      tabPrevented: key(first.close, "Tab"),
      shiftTabPrevented: key(first.close, "Tab", true),
      tabStaysInside: doc.activeElement === first.close,
    };

    key(first.close, "Escape");

    await waitFor(
      "waiting for Escape dismissal",
      () => !dialog()
    );

    await waitFor(
      "waiting for restored focus",
      () => doc.activeElement === chart
    );

    result.escapeClosed = true;
    result.focusRestored = true;
    result.afterEscape = await settledHeight();

    const second = await openWith(" ");

    result.spaceOpened = true;
    result.beforeSpace = second.before;
    result.duringSpace = await settledHeight();
    result.chartHeightBeforeSpace = second.chartHeightBefore;
    result.chartHeightDuringSpace = rect(chart).height;

    second.close.click();

    await waitFor(
      "waiting for close button dismissal",
      () => !dialog()
    );

    await waitFor(
      "waiting for second focus restoration",
      () => doc.activeElement === chart
    );

    result.closeButtonWorked = true;
    result.focusRestoredAgain = true;
    result.afterClose = await settledHeight();

    output.textContent = JSON.stringify(result);
  } catch (error) {
    output.textContent = JSON.stringify({
      error: String(error),
      stage: progress.textContent,
      chartCount: frame.contentDocument
        ?.querySelectorAll(".hb-chart").length,
      renderedText: frame.contentDocument
        ?.getElementById("hb-standalone-root")
        ?.textContent?.slice(0, 600),
      chartCandidates: [...(
        frame.contentDocument?.querySelectorAll(
          ".hb-chart [role], .hb-chart [tabindex]"
        ) || []
      )].slice(0, 20).map(element => ({
        tag: element.tagName,
        role: element.getAttribute("role"),
        tabindex: element.getAttribute("tabindex"),
        popup: element.getAttribute("aria-haspopup"),
        label: element.getAttribute("aria-label"),
      })),
    });
  }
})();
"""


@pytest.mark.parametrize(
    ("width", "height", "scheme", "headline_css"),
    [
        (1100, 900, "light", ""),
        (375, 300, "dark", ""),
        # Exercise headline reflow without relying on a particular installed font.
        (375, 300, "dark", ".hb-chart-big {letter-spacing:1.1px !important;} "
         ".hb-chart-at {letter-spacing:1.5px !important;}"),
    ],
    ids=["desktop-light", "phone-short-dark", "phone-short-dark-wide-headline"],
)
def test_compiled_standalone_chart_overlay(
    standalone_bundle: bytes,
    tmp_path: Path,
    width: int,
    height: int,
    scheme: str,
    headline_css: str,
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

    catalog = json.loads(
        (ROOT / "core" / "catalog.json").read_text(encoding="utf-8")
    )

    examples = {
        item["kind"]: item["example"]
        for item in catalog["blocks"]
    }

    data = [
        examples["chart"],
        {"type": "text", "text": "Content below the chart."},
        examples["checklist"],
    ]

    payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")
    bundle = standalone_bundle.decode("utf-8")

    policy = (
        "default-src 'none'; "
        f"script-src {script_hash(bundle)}; "
        "style-src 'unsafe-inline'; "
        "connect-src 'none'; img-src data:; "
        "object-src 'none'; frame-src 'none'; "
        "worker-src 'none'; base-uri 'none'; form-action 'none'"
    )

    child = (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="'
        + html.escape(policy, quote=True)
        + '"><meta name="viewport" content="width=device-width, initial-scale=1">'
        + f"<style>html {{ color-scheme: {scheme}; }}</style>"
        + f"<style>{headline_css}</style>"
        + '</head><body><div id="hb-standalone-root"></div>'
        '<script type="application/json" id="hb-standalone-data">'
        + payload
        + "</script><script>"
        + bundle
        + "</script></body></html>"
    )

    # Keep the filename required by the upstream CDP helper.
    page = tmp_path / "probe.html"

    page.write_text(
        '<!doctype html><html><head><meta charset="utf-8"></head>'
        '<body style="margin:0"><iframe id="board-frame" '
        f'style="display:block;border:0;width:{width}px;height:{height}px" '
        'srcdoc="'
        + html.escape(child, quote=True)
        + '"></iframe><pre id="probe-progress">starting</pre>'
        '<pre id="probe-result">pending</pre><script>'
        + OVERLAY_PROBE
        + "</script></body></html>",
        encoding="utf-8",
    )

    result = json.loads(
        run_responsive_probe(
            chrome, page, tmp_path,
            after_probe=verify_trusted_overlay,
        )
    )

    print(
        f"\nOVERLAY {width}x{height} {scheme}: "
        + json.dumps(result, sort_keys=True)
    )

    assert "error" not in result, result
    assert result["viewport"] == {"width": width, "height": height}

    assert result["dialogCount"] == 1
    assert result["role"] == "dialog"
    assert result["modal"] == "true"
    assert result["datum"]
    assert result["rows"] > 0

    overlay = result["overlay"]
    assert abs(overlay["x"]) <= 1
    assert abs(overlay["y"]) <= 1
    assert abs(overlay["width"] - width) <= 1
    assert abs(overlay["height"] - height) <= 1

    card = result["card"]
    assert card["width"] > 0
    assert card["height"] > 0
    assert card["x"] >= -1
    assert card["y"] >= -1
    assert card["x"] + card["width"] <= width + 1
    assert card["y"] + card["height"] <= height + 1

    close = result["close"]
    assert close["width"] > 0
    assert close["height"] > 0
    assert close["x"] >= -1
    assert close["y"] >= -1
    assert close["x"] + close["width"] <= width + 1
    assert close["y"] + close["height"] <= height + 1

    assert abs(result["during"] - result["before"]) <= 1
    assert abs(result["afterEscape"] - result["before"]) <= 1
    assert abs(result["duringSpace"] - result["beforeSpace"]) <= 1
    assert abs(result["afterClose"] - result["beforeSpace"]) <= 1
    assert abs(result["chartHeightDuringSpace"] - result["chartHeightBeforeSpace"]) <= 1

    assert abs(
        result["chartHeightDuring"] - result["chartHeightBefore"]
    ) <= 1

    for check in (
        "focusOnClose",
        "tabPrevented",
        "shiftTabPrevented",
        "tabStaysInside",
        "escapeClosed",
        "focusRestored",
        "spaceOpened",
        "closeButtonWorked",
        "focusRestoredAgain",
    ):
        assert result[check], check
