"""Disabled standalone actions look unavailable without hiding board data."""

import html
import json
import shutil
from pathlib import Path

import pytest

from test_standalone_browser import (
    ROOT,
    run_responsive_probe,
    script_hash,
    # Explicit re-export: pytest discovers this imported fixture.
    standalone_bundle as standalone_bundle,
)

PROBE = r"""
(() => {
  const timer = setInterval(() => {
    const root = document.getElementById("hb-standalone-root");
    if (!root.querySelector(".hb-suggestions")) return;

    const required = [
      ".hb-card-action",
      ".hb-card-secondary",
      ".hb-sug-accept",
      ".hb-sug-skip",
      "button.hb-task-hit",
      ".hb-actions button.hb-pill",
      ".hb-form-foot button.hb-pill"
    ];

    const missing = required.filter(
      selector => !root.querySelector(selector)
    );

    if (missing.length) {
      document.getElementById("probe-result").textContent =
        JSON.stringify({error: "Missing controls", missing});
      clearInterval(timer);
      return;
    }

    const actions = [
      ...root.querySelectorAll(
        "button:disabled:is(" +
        ".hb-card-action, .hb-card-secondary, .hb-sug-btn, " +
        ".hb-pill, .hb-cal-ask, .hb-prep-ask, .hb-tr-help)"
      )
    ];

    const reference = document.createElement("span");
    const blocks = root.querySelector(".hb-blocks");
    blocks.append(reference);

    reference.style.color = "var(--hb-ink-2)";
    const neutral = getComputedStyle(reference).color;

    reference.style.color = "var(--hb-good)";
    const good = getComputedStyle(reference).color;
    reference.remove();

    const describe = el => {
      const s = getComputedStyle(el);
      return {
        label: el.textContent.trim(),
        className: el.className,
        disabled: el.matches(":disabled"),
        cursor: s.cursor,
        color: s.color,
        background: s.backgroundColor,
        opacity: s.opacity,
        decoration: s.textDecorationLine,
        transform: s.transform
      };
    };

    const task = root.querySelector("button.hb-task-hit");
    const status = task.querySelector(".hb-task-box");
    const checklist = root.querySelector(
      '.hb-checklist [role="checkbox"]'
    );
    const ranges = [
      ...root.querySelectorAll('input[type="range"]')
    ];

    const result = {
      required: required.map(
        selector => describe(root.querySelector(selector))
      ),
      actions: actions.map(describe),
      allDisabled: [
        ...root.querySelectorAll("button:disabled")
      ].map(describe),
      neutral,
      good,
      taskStatusColor: getComputedStyle(status).color,
      taskOpacity: getComputedStyle(task).opacity,
      taskReadable: task.textContent.includes("Review renderer"),
      localChecklist: !!checklist &&
        !checklist.matches(":disabled"),
      enabledRanges: ranges.filter(
        el => !el.matches(":disabled")
      ).length,
      enabledFormInputs: [
        ...root.querySelectorAll(
          ".hb-form input, .hb-form textarea, .hb-form select"
        )
      ].filter(el => !el.matches(":disabled")).length,
      noBlockFailure: !root.querySelector(".hb-block-failed"),
      dark: document.documentElement.classList.contains("dark")
    };

    document.getElementById("probe-result").textContent =
      JSON.stringify(result);

    clearInterval(timer);
  }, 25);
})();
"""


@pytest.mark.parametrize("scheme", ["light", "dark"])
def test_disabled_action_appearance(
    standalone_bundle: bytes,
    tmp_path: Path,
    scheme: str,
):
    chrome = next(
        (
            binary
            for name in (
                "google-chrome",
                "chromium",
                "chromium-browser",
                "chrome",
            )
            if (binary := shutil.which(name))
        ),
        None,
    )

    if chrome is None:
        pytest.skip("Chrome/Chromium unavailable")

    catalog = json.loads(
        (ROOT / "core" / "catalog.json").read_text()
    )

    examples = {
        entry["kind"]: entry["example"]
        for entry in catalog["blocks"]
    }

    data = [
        {
            "type": "cards",
            "items": [
                {
                    "id": "renderer",
                    "title": "Renderer integration",
                    "status": "active",
                    "action": {
                        "label": "Open details",
                        "run": "Show renderer details",
                    },
                    "secondary": {
                        "label": "Documentation",
                        "url": "https://example.org/docs",
                    },
                }
            ],
        },
        {
            "type": "tasks",
            "items": [
                {
                    "title": "Review renderer",
                    "status": "doing",
                    "priority": "high",
                    "run": "Review renderer",
                }
            ],
        },
        {
            "type": "suggestions",
            "items": [
                {
                    "text": "Improve renderer",
                    "reason": "Keep existing behavior",
                    "accept": "Accept renderer improvement",
                    "skip": "Skip renderer improvement",
                }
            ],
        },
        {
            "type": "actions",
            "items": [
                {"label": "Continue", "run": "Continue review"}
            ],
        },
        examples["form"],
        examples["checklist"],
        examples["widget"],
    ]

    # Cover other available action-bearing catalog examples.
    for kind in (
        "calendar",
        "upnext",
        "list",
        "prepared",
        "tiles",
        "tracker",
        "steps",
    ):
        if kind in examples:
            data.append(examples[kind])

    payload = json.dumps(data, ensure_ascii=True).replace(
        "<", "\\u003c"
    )

    bundle = standalone_bundle.decode("utf-8")

    policy = (
        "default-src 'none'; "
        f"script-src {script_hash(bundle)} {script_hash(PROBE)}; "
        "style-src 'unsafe-inline'; "
        "connect-src 'none'; img-src data:; "
        "object-src 'none'; frame-src 'none'; "
        "worker-src 'none'; base-uri 'none'; form-action 'none'"
    )

    page = tmp_path / "probe.html"

    page.write_text(
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="'
        + html.escape(policy, quote=True)
        + '">'
        + f"<style>html {{color-scheme:{scheme};}}</style>"
        + '</head><body><div id="hb-standalone-root"></div>'
        + '<script type="application/json" id="hb-standalone-data">'
        + payload
        + "</script><script>"
        + bundle
        + '</script><pre id="probe-result" hidden>pending</pre>'
        + "<script>"
        + PROBE
        + "</script></body></html>",
        encoding="utf-8",
    )

    result = json.loads(
        run_responsive_probe(chrome, page, tmp_path)
    )

    assert "error" not in result, result
    assert result["dark"] == (scheme == "dark")
    assert result["noBlockFailure"]

    assert all(
        control["disabled"] for control in result["required"]
    )

    assert result["localChecklist"]
    assert result["enabledRanges"] > 0
    assert result["enabledFormInputs"] > 0

    assert result["taskReadable"]
    assert result["taskStatusColor"] == result["good"]
    assert result["taskOpacity"] == "1"

    assert len(result["actions"]) >= 6

    problems = []

    for control in result["allDisabled"]:
        if (
            control["cursor"] != "default"
            or control["transform"] != "none"
        ):
            problems.append(control)

    for control in result["actions"]:
        if (
            control["color"] != result["neutral"]
            or control["opacity"] != "1"
            or control["decoration"] != "none"
        ):
            problems.append(control)

    print(
        f"\n{scheme}: "
        f"{len(result['allDisabled'])} disabled buttons; "
        f"{len(result['actions'])} neutral action controls"
    )

    assert not problems, f"disabled appearance: {problems}"
