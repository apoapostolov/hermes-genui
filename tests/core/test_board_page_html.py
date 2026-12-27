"""Standalone HTML serialization and executable-script boundaries."""

import base64
import hashlib
import importlib
import json
from html.parser import HTMLParser

import pytest

from conftest import load_plugin_package

load_plugin_package()

snapshots = importlib.import_module(
    "hermes_genui.core.board_page_snapshot"
)

BOARD_ID = "7f3a09bc"

# Trusted synthetic renderer used only in serialization unit tests.
# The real accepted renderer is exercised during browser acceptance.
RENDERER = b'window.genuiFixture = "<script";'

HOSTILE_TEXT = (
    '</script><script>window.unexpected = true</script>'
    '<img src="https://example.invalid/image">'
    '<!-- <script> </ScRiPt> -->'
    ' &amp; &quot; < > " \' '
    'Résumé — 東京 — \U0001f600'
    '\u2028\u2029'
    '\r\n\x00'
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


@pytest.fixture
def producer():
    return importlib.import_module(
        "hermes_genui.core.board_page_html"
    )


def make_snapshot(tmp_path, board, state=None):
    root = tmp_path / "store"
    root.mkdir()

    (root / f"{BOARD_ID}.json").write_text(
        json.dumps(board, ensure_ascii=False),
        encoding="utf-8",
    )

    if state is not None:
        (root / f"{BOARD_ID}.state.json").write_text(
            json.dumps(state, ensure_ascii=False),
            encoding="utf-8",
        )

    return snapshots.read_snapshot(BOARD_ID, root=root)


@pytest.fixture
def snapshot(tmp_path):
    return make_snapshot(
        tmp_path,
        [{"type": "text", "text": "Example board"}],
        {"historical": 42},
    )


class PageParser(HTMLParser):
    """Inspect the document structure without executing its script."""

    def __init__(self):
        super().__init__(convert_charrefs=False)

        self.elements = []
        self.scripts = []
        self.active_script = None

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, attrs))

        if tag == "script":
            assert self.active_script is None

            self.active_script = {
                "attrs": dict(attrs),
                "text": "",
            }

    def handle_data(self, data):
        if self.active_script is not None:
            self.active_script["text"] += data

    def handle_endtag(self, tag):
        if tag == "script":
            assert self.active_script is not None

            self.scripts.append(self.active_script)
            self.active_script = None


def inspect(page):
    assert isinstance(page.html, bytes)
    assert isinstance(page.csp, str)

    parser = PageParser()

    parser.feed(page.html.decode("utf-8", errors="strict"))
    parser.close()

    assert parser.active_script is None

    return parser


def produce(producer, snapshot, renderer=RENDERER):
    return producer.render_page(
        snapshot,
        renderer=renderer,
        expected_sha256=digest(renderer),
    )


@pytest.mark.parametrize("envelope", [False, True])
def test_board_and_state_round_trip(
    producer, tmp_path, envelope
):
    blocks = [{"type": "text", "text": "Résumé — 東京"}]

    board = (
        {
            "version": 1,
            "blocks": blocks,
            "align": "center",
            "text_align": "left",
            "future_field": {"keep": True},
        }
        if envelope else blocks
    )

    state = {
        "0": [0, 2],
        "historical": {"label": "東京", "keep": True},
    }

    snapshot = make_snapshot(tmp_path, board, state)

    page = produce(producer, snapshot)
    parsed = inspect(page)

    assert len(parsed.scripts) == 3

    data, saved, executable = parsed.scripts

    assert data["attrs"] == {
        "id": "hb-standalone-data",
        "type": "application/json",
    }

    assert saved["attrs"] == {
        "id": "hb-standalone-state",
        "type": "application/json",
    }

    assert json.loads(data["text"]) == board

    assert json.loads(saved["text"]) == {
        "boardVersion": 1,
        "current": True,
        "state": state,
    }

    assert executable["attrs"] == {}
    assert executable["text"].encode("utf-8") == RENDERER

    roots = [
        attrs
        for tag, attrs in parsed.elements
        if dict(attrs).get("id") == "hb-standalone-root"
    ]

    assert len(roots) == 1


def test_missing_state_serializes_as_empty_object(
    producer, tmp_path
):
    snapshot = make_snapshot(
        tmp_path,
        [{"type": "text", "text": "No stored state"}],
    )

    parsed = inspect(produce(producer, snapshot))

    assert json.loads(parsed.scripts[1]["text"]) == {
        "boardVersion": 1,
        "current": True,
        "state": {},
    }


def test_hostile_json_remains_data(
    producer, tmp_path
):
    board = [
        {
            "type": "text",
            "text": HOSTILE_TEXT,
            HOSTILE_TEXT: {"preserve": HOSTILE_TEXT},
        },
    ]

    state = {
        HOSTILE_TEXT: HOSTILE_TEXT,
        "__proto__": {"preserve": True},
        "constructor": "ordinary JSON data",
    }

    snapshot = make_snapshot(tmp_path, board, state)

    page = produce(producer, snapshot)
    parsed = inspect(page)

    assert len(parsed.scripts) == 3

    assert json.loads(parsed.scripts[0]["text"]) == board
    assert json.loads(parsed.scripts[1]["text"])["state"] == state

    for script in parsed.scripts[:2]:
        # No literal less-than character may occur in embedded JSON.
        assert "<" not in script["text"]

    assert b"window.unexpected = true</script>" not in page.html

    assert not any(
        tag in {
            "img", "iframe", "object",
            "embed", "link", "form", "base",
        }
        for tag, _ in parsed.elements
    )

    assert not any(
        key.lower().startswith("on")
        for _, attrs in parsed.elements
        for key, _ in attrs
    )


def test_csp_matches_exact_executable_bytes(
    producer, snapshot
):
    page = produce(producer, snapshot)
    parsed = inspect(page)

    executable = parsed.scripts[-1]["text"].encode("utf-8")

    expected_hash = base64.b64encode(
        hashlib.sha256(executable).digest()
    ).decode("ascii")

    assert executable == RENDERER

    expected = {
        "default-src": ["'none'"],
        "script-src": [f"'sha256-{expected_hash}'"],
        "style-src": ["'unsafe-inline'"],
        "connect-src": ["'none'"],
        "img-src": ["data:"],
        "object-src": ["'none'"],
        "frame-src": ["'none'"],
        "worker-src": ["'none'"],
        "base-uri": ["'none'"],
        "form-action": ["'none'"],
    }

    directives = {}

    for directive in page.csp.split(";"):
        parts = directive.split()

        if not parts:
            continue

        assert parts[0] not in directives
        directives[parts[0]] = parts[1:]

    for name, values in expected.items():
        assert directives[name] == values

    assert "'unsafe-eval'" not in page.csp

    assert directives["script-src"] == [
        f"'sha256-{expected_hash}'"
    ]

    policies = [
        dict(attrs)["content"]
        for tag, attrs in parsed.elements
        if tag == "meta"
        and dict(attrs).get("http-equiv", "").lower()
        == "content-security-policy"
    ]

    assert policies == [page.csp]

    # The CSP must precede all script elements.
    first_script = next(
        i for i, (tag, _) in enumerate(parsed.elements)
        if tag == "script"
    )

    policy_index = next(
        i for i, (tag, attrs) in enumerate(parsed.elements)
        if tag == "meta"
        and dict(attrs).get("http-equiv", "").lower()
        == "content-security-policy"
    )

    assert policy_index < first_script


def test_page_is_deterministic(producer, snapshot):
    first = produce(producer, snapshot)
    second = produce(producer, snapshot)

    assert first.html == second.html
    assert first.csp == second.csp


def test_wrong_renderer_digest_is_refused(
    producer, snapshot
):
    with pytest.raises(producer.PageUnavailable):
        producer.render_page(
            snapshot,
            renderer=RENDERER,
            expected_sha256=digest(RENDERER + b" "),
        )


@pytest.mark.parametrize(
    "renderer",
    [
        b"",
        b" \t\n",
        b"\xff",
        b"\xef\xbb\xbf" + RENDERER,
        b"/*\r\n*/" + RENDERER,
        b"/*\x00*/" + RENDERER,
        b'window.fixture = "</script>";',
        b'window.fixture = "</ScRiPt>";',
        b'window.fixture = "<!--";',
    ],
    ids=[
        "empty",
        "whitespace",
        "invalid-utf8",
        "bom",
        "carriage-return",
        "nul",
        "closing-script",
        "mixed-case-closing-script",
        "html-comment-opener",
    ],
)
def test_unsafe_inline_renderer_is_refused(
    producer, snapshot, renderer
):
    # Even matching integrity metadata cannot make unsafe inline
    # script bytes acceptable for HTML embedding.
    with pytest.raises(producer.PageUnavailable):
        produce(producer, snapshot, renderer)


def test_renderer_over_page_limit_is_refused(
    producer, snapshot
):
    assert producer.MAX_PAGE_BYTES == 4_000_000

    renderer = b"/*" + b"x" * 4_000_000 + b"*/"

    with pytest.raises(producer.PageUnavailable):
        produce(producer, snapshot, renderer)


def test_total_html_over_page_limit_is_refused(
    producer, snapshot
):
    # Renderer alone is under the ceiling; HTML overhead puts
    # the complete document over it.
    limit = producer.MAX_PAGE_BYTES

    renderer = b"/*" + b"x" * (limit - 5) + b"*/"

    assert len(renderer) == limit - 1

    with pytest.raises(producer.PageUnavailable):
        produce(producer, snapshot, renderer)


def test_edited_page_refuses_unmapped_state(producer):
    board = {"version": 2, "blocks": [{"type": "text", "text": "New"}]}
    for snapshot in (
        snapshots.BoardSnapshot(board, {"0": [0]}, 2),
        snapshots.BoardSnapshot(board, {}, 1),
    ):
        with pytest.raises(producer.PageUnavailable):
            produce(producer, snapshot)
