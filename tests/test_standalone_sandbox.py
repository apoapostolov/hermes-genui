"""Test the compiled standalone renderer in an opaque-origin iframe.

The parent/child messages are test instrumentation only. They do not
define or authorize a production Hermes bridge.
"""
from __future__ import annotations

import html
import json
import shutil
import time
from pathlib import Path

import pytest

from test_standalone_browser import (
    ROOT,
    run_responsive_probe,
    script_hash,
    standalone_bundle,  # noqa: F401 - shared pytest fixture
)


HOSTILE_TEXT = (
    '</script><script id="hb-injected">'
    'globalThis.hbInjected = true</script>'
    '<img id="hb-injected-image" src="invalid">'
    '<svg id="hb-injected-svg" onload="globalThis.hbInjected=true"></svg>'
    '<a id="hb-injected-link" href="javascript:void(0)">link</a>'
    '&lt;img id=&quot;hb-entity-image&quot;&gt;'
    ' Unicode: \u2028separator\u2029end. '
    'Quotes: "double", ampersand &, backslash \\ and café.'
)


CHILD_PROBE = """
(async () => {
  const report = result => {
    parent.postMessage({
      type: "standalone-sandbox-test",
      result,
    }, "*");
  };

  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  const waitFor = async (label, condition) => {
    for (let i = 0; i < 100; i++) {
      const value = condition();
      if (value) return value;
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

  const checks = {};

  try {
    Object.assign(checks, {
      opaqueOrigin: self.origin === "null",
      embedded: parent !== self,
      parentDocumentBlocked: blocked(() => parent.document.body),
      parentLocationBlocked: blocked(() => parent.location.href),
      localStorageReadBlocked: blocked(() =>
        localStorage.getItem("hb-sandbox-test")
      ),
      localStorageWriteBlocked: blocked(() =>
        localStorage.setItem("hb-sandbox-test", "synthetic")
      ),
      sessionStorageReadBlocked: blocked(() =>
        sessionStorage.getItem("hb-sandbox-test")
      ),
      sessionStorageWriteBlocked: blocked(() =>
        sessionStorage.setItem("hb-sandbox-test", "synthetic")
      ),
      cookieReadBlocked: blocked(() => document.cookie),
      cookieWriteBlocked: blocked(() => {
        document.cookie = "hb_sandbox_test=synthetic";
      }),
      noHermesBridge: typeof window.hermes === "undefined",
    });

    const root = document.getElementById("hb-standalone-root");

    await waitFor("renderer", () =>
      root.querySelector(".hb-blocks") &&
      root.querySelector(".hb-chart") &&
      root.querySelector(".hb-widget")
    );

    const tick = await waitFor("checklist", () =>
      root.querySelector('[role="checkbox"]')
    );

    const section = await waitFor("section", () =>
      [...root.querySelectorAll("button")]
        .find(button => button.textContent.includes("Getting there"))
    );

    const data = JSON.parse(
      document.getElementById("hb-standalone-data").textContent
    );

    checks.boardRendered =
      root.textContent.includes("Standalone isolation ready");

    checks.stylesInstalled =
      !!document.getElementById("hb-standalone-styles")?.sheet;

    checks.widgetRendered = !!root.querySelector(".hb-widget");
    checks.chartRendered = !!root.querySelector(".hb-chart");

    checks.hostilePayloadRetained =
      data[1].text.includes('id="hb-injected"');

    checks.hostileMarkupIsText =
      root.textContent.includes(data[1].text);

    checks.entityTextPreserved =
      root.textContent.includes(
        "&lt;img id=&quot;hb-entity-image&quot;&gt;"
      );

    checks.unicodePreserved =
      data[1].text.includes(String.fromCodePoint(0x2028)) &&
      data[1].text.includes(String.fromCodePoint(0x2029)) &&
      data[1].text.includes("café");

    checks.noInjectedElements = [
      "hb-injected",
      "hb-injected-image",
      "hb-injected-svg",
      "hb-injected-link",
      "hb-entity-image",
    ].every(id => !document.getElementById(id));

    checks.noInjectedAttributes = !root.querySelector(
      '[onload], [onerror], [onclick], [href^="javascript:"]'
    );

    checks.noInjectedExecution =
      typeof globalThis.hbInjected === "undefined";

    const before = tick.getAttribute("aria-checked");

    tick.click();

    await waitFor("checklist change", () =>
      tick.getAttribute("aria-checked") !== before
    );

    checks.checklistInteractive = true;

    checks.sectionInitiallyClosed =
      !root.textContent.includes("Fly to Coimbatore");

    section.click();

    await waitFor("section expansion", () =>
      root.textContent.includes("Fly to Coimbatore")
    );

    checks.sectionInteractive = true;

    section.click();

    await waitFor("section collapse", () =>
      !root.textContent.includes("Fly to Coimbatore")
    );

    checks.sectionCollapses = true;

    const chart = await waitFor("focusable chart", () =>
      root.querySelector('.hb-chart [role="img"][tabindex="0"]')
    );

    const key = (target, name) => target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
      })
    );

    // Test-only activation control. It grants no host privileges.
    // CDP delivers a trusted click without reading the child document.
    const activation = document.createElement("button");
    activation.type = "button";
    activation.textContent = "Activate test frame";
    activation.style.cssText = [
      "position:fixed",
      "top:8px",
      "left:8px",
      "width:160px",
      "height:32px",
      "z-index:2147483647",
    ].join(";");

    document.body.append(activation);

    await new Promise(resolve => {
      activation.addEventListener("click", event => {
        if (!event.isTrusted) return;

        checks.trustedActivation = true;
        checks.userActivationObserved =
          navigator.userActivation.isActive;

        activation.remove();
        resolve();
      });

      report({
        phase: "activation-required",
        checks,
        focus: {
          documentHasFocus: document.hasFocus(),
          activeTag: document.activeElement?.tagName,
        },
      });
    });

    await waitFor("activated document focus", () =>
      document.hasFocus()
    );

    checks.documentFocusedAfterActivation = true;

    chart.focus();

    await waitFor("chart receives focus", () =>
      document.activeElement === chart
    );

    checks.chartFocusedBeforeOpening = true;

    key(chart, "ArrowRight");
    await pause(100);
    key(chart, "Enter");

    const dialog = await waitFor("chart detail", () =>
      root.querySelector(".hb-chart-detail")
    );

    checks.chartDetailInteractive =
      dialog.getAttribute("role") === "dialog" &&
      dialog.getAttribute("aria-modal") === "true" &&
      dialog.querySelectorAll(".hb-detail-row").length > 0;

    const close = dialog.querySelector(".hb-overlay-close");

    await waitFor("chart detail focus", () =>
      close && document.activeElement === close
    );

    key(close, "Escape");

    await waitFor("chart detail dismissal", () =>
      !root.querySelector(".hb-chart-detail")
    );

    await waitFor("chart focus restoration", () =>
      document.activeElement === chart
    );

    checks.chartDetailDismissed = true;
    checks.chartFocusRestored = true;
    checks.noBlockFailure = !root.querySelector(".hb-block-failed");

    report({
      checks,
      viewport: {
        width: innerWidth,
        height: innerHeight,
      },
    });
  } catch (error) {
    report({
      error: String(error),
      stack: error.stack,
      checks,
      focus: {
        documentHasFocus: document.hasFocus(),
        activeTag: document.activeElement?.tagName,
        activeClass: document.activeElement?.getAttribute("class"),
        activeLabel: document.activeElement?.getAttribute("aria-label"),
        dialogPresent: !!document.querySelector(".hb-chart-detail"),
        closePresent: !!document.querySelector(".hb-overlay-close"),
        userActivation: navigator.userActivation.isActive,
        stickyActivation: navigator.userActivation.hasBeenActive,
      },
    });
  }
})();
"""


PARENT_PROBE = """
(() => {
  const blocked = operation => {
    try {
      operation();
      return false;
    } catch (error) {
      return error.name === "SecurityError";
    }
  };

  window.addEventListener("message", event => {
    const frame = document.getElementById("board-frame");

    // Instrumentation only: accept results from this exact child.
    if (!frame || event.source !== frame.contentWindow) return;
    if (event.origin !== "null") return;
    if (event.data?.type !== "standalone-sandbox-test") return;

    const control = document.getElementById("control-frame");

    const result = {
      origin: event.origin,
      exactSandbox: frame.getAttribute("sandbox") === "allow-scripts",
      parentContentDocumentBlocked: frame.contentDocument === null,
      parentWindowDocumentBlocked: blocked(() =>
        frame.contentWindow.document.body
      ),
      positiveControlReadable:
        control.contentDocument?.getElementById("control-marker")
          ?.textContent === "Readable control",
      parentMarkerIntact:
        document.getElementById("parent-marker").textContent
          === "Trusted parent",
      child: event.data.result,
    };

    document.getElementById("probe-result").textContent =
      JSON.stringify(result);
  });
})();
"""


@pytest.mark.parametrize(
    ("width", "height", "scheme"),
    [
        (1100, 900, "light"),
        (375, 300, "dark"),
    ],
    ids=["desktop-light", "phone-dark"],
)
def test_compiled_standalone_opaque_origin(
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

    catalog = json.loads(
        (ROOT / "core" / "catalog.json").read_text(encoding="utf-8")
    )

    examples = {
        item["kind"]: item["example"]
        for item in catalog["blocks"]
    }

    data = [
        {"type": "text", "text": "Standalone isolation ready"},
        {"type": "text", "text": HOSTILE_TEXT},
        examples["chart"],
        examples["checklist"],
        examples["section"],
        examples["widget"],
    ]

    payload = json.dumps(data, ensure_ascii=True).replace("<", "\\u003c")

    assert "</script" not in payload.lower()
    assert "<" not in payload
    assert "\u2028" not in payload
    assert "\u2029" not in payload
    assert json.loads(payload) == data

    bundle = standalone_bundle.decode("utf-8")

    assert "</script" not in bundle.lower()
    assert "</script" not in CHILD_PROBE.lower()

    policy = (
        "default-src 'none'; "
        f"script-src {script_hash(bundle)} {script_hash(CHILD_PROBE)}; "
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
        + '</head><body><div id="hb-standalone-root"></div>'
        '<script type="application/json" id="hb-standalone-data">'
        + payload
        + "</script><script>"
        + bundle
        + "</script><script>"
        + CHILD_PROBE
        + "</script></body></html>"
    )

    control = '<p id="control-marker">Readable control</p>'

    page = tmp_path / "probe.html"

    page.write_text(
        '<!doctype html><html><head><meta charset="utf-8"></head>'
        '<body style="margin:0">'
        '<span id="parent-marker" hidden>Trusted parent</span>'
        '<iframe id="control-frame" hidden srcdoc="'
        + html.escape(control, quote=True)
        + '"></iframe><pre id="probe-progress">Waiting for isolated child</pre>'
        '<pre id="probe-result">pending</pre><script>'
        + PARENT_PROBE
        + '</script><iframe id="board-frame" sandbox="allow-scripts" '
        + f'style="display:block;border:0;width:{width}px;height:{height}px" '
        + 'srcdoc="'
        + html.escape(child, quote=True)
        + '"></iframe></body></html>',
        encoding="utf-8",
    )

    completed_results = []

    def activate_frame(cdp):
        initial = json.loads(cdp.js(
            'document.getElementById("probe-result").textContent'
        ))

        if initial.get("child", {}).get("phase") != "activation-required":
            completed_results.append(initial)
            return

        print(
            "BEFORE TRUSTED INPUT: "
            + json.dumps(initial, sort_keys=True)
        )

        coordinates = json.loads(cdp.js("""
            JSON.stringify((() => {
              const frame = document.getElementById("board-frame");

              frame.scrollIntoView({block: "start"});

              const rect = frame.getBoundingClientRect();
              const x = rect.left + 88;
              const y = rect.top + 24;

              return {
                x,
                y,
                hitsFrame: document.elementFromPoint(x, y) === frame,
              };
            })())
        """))

        assert coordinates["hitsFrame"], coordinates

        cdp.js(
            'document.getElementById("probe-result").textContent = "pending"; true'
        )

        x, y = coordinates["x"], coordinates["y"]

        cdp.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)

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

        deadline = time.monotonic() + 20

        while time.monotonic() < deadline:
            raw = cdp.js(
                'document.getElementById("probe-result").textContent'
            )

            if raw != "pending":
                completed = json.loads(raw)

                if completed.get("child", {}).get("phase") != "activation-required":
                    completed_results.append(completed)
                    return

            time.sleep(0.1)

        pytest.fail("No final child report after trusted frame activation")

    initial = json.loads(
        run_responsive_probe(
            chrome, page, tmp_path,
            after_probe=activate_frame,
        )
    )

    assert completed_results, initial
    result = completed_results[0]

    print(
        f"\nOPAQUE SANDBOX {width}x{height} {scheme}: "
        + json.dumps(result, sort_keys=True)
    )

    assert result["origin"] == "null"

    for check in (
        "exactSandbox",
        "parentContentDocumentBlocked",
        "parentWindowDocumentBlocked",
        "positiveControlReadable",
        "parentMarkerIntact",
    ):
        assert result[check], check

    child_result = result["child"]

    assert "error" not in child_result, child_result

    assert child_result["viewport"] == {
        "width": width,
        "height": height,
    }

    checks = child_result["checks"]

    assert checks
    assert all(checks.values()), checks
