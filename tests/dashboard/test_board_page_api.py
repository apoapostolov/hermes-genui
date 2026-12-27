"""Router contract only: Hermes authentication is tested separately."""

import base64
import hashlib
import importlib.util
import json
from html.parser import HTMLParser

import pytest
from conftest import ROOT
from fastapi import FastAPI
from fastapi.testclient import TestClient

ID = "7f3a09bc"
PREFIX = "/api/plugins/hermes-genui"
URL = f"{PREFIX}/blocks/{ID}/page"
HOSTILE = (
    '</script><script>window.unexpected=true</script><!-- '
    '<img src="https://example.invalid"> 東京 😀\u2028\u2029\r\n\x00'
)
BOARD = [{"type": "checklist", "items": ["Passport", "Map"]}, {"type": "text", "text": HOSTILE}]
STATE = {"0": [1], "historical": {"keep": HOSTILE}}


class Scripts(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts = []
        self.policy = None
        self.images = 0
        self.current = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.current = [attrs, ""]
            self.scripts.append(self.current)
        if tag == "meta" and attrs.get("http-equiv", "").lower() == "content-security-policy":
            self.policy = attrs.get("content")
        if tag == "img":
            self.images += 1

    def handle_data(self, data):
        if self.current is not None:
            self.current[1] += data

    def handle_endtag(self, tag):
        if tag == "script":
            self.current = None


@pytest.fixture
def endpoint(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("hb_page_test_api", ROOT / "dashboard" / "plugin_api.py")
    api = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(api)
    root = tmp_path / "active" / "blocks"
    root.mkdir(parents=True)
    other = tmp_path / "other" / "blocks"
    other.mkdir(parents=True)
    monkeypatch.setattr(api.store, "default_root", lambda: root)

    def forbidden(*args, **kwargs):
        pytest.fail("The page route must not search other profiles")

    monkeypatch.setattr(api.store, "find_root", forbidden)
    monkeypatch.setattr(api.store, "profile_stores", forbidden)
    app = FastAPI()
    app.include_router(api.router, prefix=PREFIX)
    with TestClient(app) as http:
        yield http, api, root, other


def write(root, board=BOARD, state=None):
    (root / f"{ID}.json").write_text(json.dumps(board, ensure_ascii=False), encoding="utf-8")
    if state is not None:
        (root / f"{ID}.state.json").write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")


def error(response, status):
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "x-hermes-genui-page" not in response.headers
    assert response.headers["content-type"].startswith("application/json")
    assert isinstance(response.json().get("error"), str)
    assert "<script" not in response.text
    assert "synthetic private failure" not in response.text


@pytest.mark.parametrize("envelope", [False, True])
@pytest.mark.parametrize("saved", [False, True])
def test_page_returns_exact_packaged_renderer(endpoint, envelope, saved):
    http, _, root, _ = endpoint
    board = {"version": 1, "align": "center", "blocks": BOARD, "future": HOSTILE} if envelope else BOARD
    state = STATE if saved else None
    write(root, board, state)
    before = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in root.iterdir()}
    response = http.get(URL)
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/html; charset=utf-8"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-hermes-genui-page"] == "1"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "set-cookie" not in response.headers
    assert len(response.content) <= 4_000_000
    parsed = Scripts()
    parsed.feed(response.content.decode("utf-8"))
    assert len(parsed.scripts) == 3
    assert parsed.images == 0
    data, snapshot, executable = parsed.scripts
    assert data[0] == {"id": "hb-standalone-data", "type": "application/json"}
    assert snapshot[0] == {"id": "hb-standalone-state", "type": "application/json"}
    assert executable[0] == {}
    assert json.loads(data[1]) == board
    assert json.loads(snapshot[1]) == {"boardVersion": 1, "current": True, "state": state or {}}
    renderer = (ROOT / "core/assets/standalone.js").read_bytes()
    assert executable[1].encode() == renderer
    assert response.content.count(b"<script>" + renderer + b"</script>") == 1
    digest = base64.b64encode(hashlib.sha256(renderer).digest()).decode("ascii")
    assert parsed.policy == response.headers["content-security-policy"]
    assert f"script-src 'sha256-{digest}'" in parsed.policy
    assert "connect-src 'none'" in parsed.policy
    assert "img-src data:;" in parsed.policy
    assert http.get(URL).content == response.content
    assert {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in root.iterdir()} == before


@pytest.mark.parametrize("bad", ["ABCDEF12", "not-an-id", "1234567", "123456789"])
def test_bad_id(endpoint, bad):
    http, _, _, _ = endpoint
    error(http.get(f"{PREFIX}/blocks/{bad}/page"), 404)


def test_missing_board(endpoint):
    http, _, _, _ = endpoint
    error(http.get(URL), 404)


def test_foreign_board_never_used(endpoint):
    http, _, _, other = endpoint
    write(other, state=STATE)
    error(http.get(URL), 404)
    # A query hint alone cannot change the effective store in a bare router.
    error(http.get(URL, params={"profile": "other"}), 404)


def test_same_id_in_two_profiles(endpoint):
    http, _, root, other = endpoint
    write(root, [{"type": "text", "text": "active-only"}])
    write(other, [{"type": "text", "text": "other-only"}])
    response = http.get(URL)
    assert response.status_code == 200
    parsed = Scripts()
    parsed.feed(response.text)
    assert json.loads(parsed.scripts[0][1]) == [{"type": "text", "text": "active-only"}]


@pytest.mark.parametrize("raw", [b"{", b"[]", b"\xff"])
def test_invalid_board(endpoint, raw):
    http, _, root, _ = endpoint
    (root / f"{ID}.json").write_bytes(raw)
    error(http.get(URL), 404)


@pytest.mark.parametrize("raw", [b"{", b"[]", b'{"x":1,"x":2}'])
def test_invalid_state(endpoint, raw):
    http, _, root, _ = endpoint
    write(root)
    (root / f"{ID}.state.json").write_bytes(raw)
    error(http.get(URL), 409)


@pytest.mark.parametrize("version", [0, -1, True, "1", 1 << 53])
def test_unsupported_board_version(endpoint, version):
    http, _, root, _ = endpoint
    write(root, {"version": version, "blocks": BOARD})
    error(http.get(URL), 409)


def test_updated_board(endpoint):
    http, _, root, _ = endpoint
    write(root, {"version": 1, "updated_at": "2026-01-01", "blocks": BOARD})
    error(http.get(URL), 409)


def test_history_present(endpoint):
    http, _, root, _ = endpoint
    write(root)
    (root / f"{ID}.versions.json").write_text("[]", encoding="utf-8")
    error(http.get(URL), 409)


@pytest.mark.parametrize("query", ["version=1", "version=2", "version=", "version=1&version=2"])
def test_version_query_not_supported(endpoint, query):
    http, _, root, _ = endpoint
    write(root)
    error(http.get(f"{URL}?{query}"), 409)


@pytest.mark.parametrize("query", ["profile=a&profile=b", "root=/tmp", "unknown=1"])
def test_ambiguous_or_unsupported_query(endpoint, query):
    http, _, root, _ = endpoint
    write(root)
    error(http.get(f"{URL}?{query}"), 400)


@pytest.mark.parametrize("module", ["core.board_page_snapshot", "core.board_page_asset", "core.board_page_html"])
def test_missing_package_module(endpoint, monkeypatch, module):
    http, api, root, _ = endpoint
    write(root)
    original = api._pkg_module
    monkeypatch.setattr(api, "_pkg_module", lambda sub: None if sub == module else original(sub))
    error(http.get(URL), 503)


@pytest.mark.parametrize("module,method,exception", [
    ("core.board_page_snapshot", "read_snapshot", "SnapshotUnavailable"),
    ("core.board_page_asset", "load_renderer", "AssetUnavailable"),
    ("core.board_page_html", "render_page", "PageUnavailable"),
])
def test_unavailable_components(endpoint, monkeypatch, module, method, exception):
    http, api, root, _ = endpoint
    write(root)
    component = api._pkg_module(module)
    assert component is not None

    def unavailable(*args, **kwargs):
        raise getattr(component, exception)("synthetic private failure")

    monkeypatch.setattr(component, method, unavailable)
    error(http.get(URL), 503)


def test_unavailable_store_root(endpoint, monkeypatch):
    http, api, root, _ = endpoint
    write(root)

    def unavailable():
        raise OSError("synthetic private failure")

    monkeypatch.setattr(api.store, "default_root", unavailable)
    error(http.get(URL), 503)


@pytest.mark.parametrize("mode", ["missing", "corrupt"])
def test_actual_asset_failure(endpoint, monkeypatch, tmp_path, mode):
    http, api, root, _ = endpoint
    write(root)
    asset = api._pkg_module("core.board_page_asset")
    assert asset is not None
    assets = tmp_path / "assets"
    assets.mkdir()
    monkeypatch.setattr(asset, "_ASSET_DIR", assets)
    if mode == "corrupt":
        (assets / "standalone.js").write_bytes(b"window.changed=true;")
        (assets / "standalone.sha256").write_text("0" * 64 + "\n", encoding="ascii")
    error(http.get(URL), 503)


@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE"])
def test_page_is_get_only(endpoint, method):
    http, _, root, _ = endpoint
    write(root)
    assert http.request(method, URL).status_code == 405


def test_photo_opt_in_policy(endpoint):
    http, _, root, _ = endpoint
    write(root, BOARD, STATE)
    off = http.get(URL)
    on = http.get(URL, params={"images": "1"})
    assert off.status_code == 200
    assert on.status_code == 200
    assert on.headers["content-security-policy"] == off.headers["content-security-policy"].replace(
        "img-src data:", "img-src https: data:"
    )
    assert b'id="hb-standalone-root" data-remote-images="1"' in on.content
    assert b'id="hb-standalone-root" data-remote-images=' not in off.content
    assert on.headers["referrer-policy"] == "no-referrer"
    assert on.headers["cache-control"] == "no-store"
    assert on.headers["x-hermes-genui-page"] == "1"
    parsed = Scripts()
    parsed.feed(on.text)
    assert parsed.policy == on.headers["content-security-policy"]
    assert parsed.images == 0  # the producer never emits model-authored markup
    assert json.loads(parsed.scripts[0][1]) == BOARD
    assert json.loads(parsed.scripts[1][1]) == {"boardVersion": 1, "current": True, "state": STATE}


@pytest.mark.parametrize("query", ["images=0", "images=true", "images=", "images=1&images=1",
                                   "images=1&images=0", "images=1&profile=a&profile=b", "images=1&unknown=1"])
def test_invalid_photo_option(endpoint, query):
    http, _, root, _ = endpoint
    write(root)
    error(http.get(f"{URL}?{query}"), 400)


def test_photo_option_does_not_change_profile_scope(endpoint):
    http, _, _, other = endpoint
    write(other)
    error(http.get(URL, params={"images": "1", "profile": "other"}), 404)


@pytest.mark.parametrize("images", [False, True])
def test_edited_board_preview(endpoint, images):
    http, _, root, _ = endpoint
    board = {"version": 2, "updated_at": "2026-12-12T00:00:00Z", "blocks": BOARD}
    write(root, board, STATE)
    (root / f"{ID}.versions.json").write_text(json.dumps({"versions": [{"version": 1, "board": BOARD}]}))
    before = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in root.iterdir()}
    response = http.get(URL, params={"images": "1"} if images else {})
    assert response.status_code == 200
    assert response.headers["x-hermes-genui-page"] == "1"
    parsed = Scripts()
    parsed.feed(response.text)
    assert json.loads(parsed.scripts[0][1]) == board
    assert json.loads(parsed.scripts[1][1]) == {"boardVersion": 2, "current": True, "state": {}}
    assert ("img-src https:" in parsed.policy) is images
    assert parsed.policy == response.headers["content-security-policy"]
    assert {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in root.iterdir()} == before
