import importlib
import sys
import types

import httpx
import pytest

from conftest import load_plugin_package

load_plugin_package()
surface = importlib.import_module("hermes_genui.core.surface")
tools = importlib.import_module("hermes_genui.tools.show_blocks")
markets = importlib.import_module("hermes_genui.tools.market_history")
photos = importlib.import_module("hermes_genui.tools.photos")
plugin_store = importlib.import_module("hermes_genui.core.store")


def env(**values):
    return lambda name: values.get(name, "")


@pytest.mark.parametrize(("values", "draws"), [
    ({"HERMES_SESSION_PLATFORM": "local"}, True),
    ({"HERMES_SESSION_SOURCE": "desktop"}, True),
    ({"HERMES_SESSION_PLATFORM": "telegram"}, False),
    ({"HERMES_SESSION_SOURCE": "cli"}, False),
    ({"HERMES_PLATFORM": "slack"}, False),
    ({}, True),  # unknown surface: keep drawing, as before
])
def test_can_draw(values, draws):
    assert surface.can_draw(env(**values)) is draws


@pytest.fixture
def text_surface(tmp_path, monkeypatch):
    monkeypatch.setattr(surface, "can_draw", lambda getenv=None, session_id="": False)
    monkeypatch.setattr(plugin_store, "default_root", lambda: tmp_path)
    return tmp_path


def test_show_blocks_says_it_cant_draw_here_and_stores_nothing(text_surface):
    result = tools.show_blocks({"blocks": [{"type": "text", "text": "hi"}]})
    assert "can't draw blocks" in result and "::blocks" not in result
    assert list(text_surface.glob("*.json")) == []


def test_market_history_returns_only_the_summary(text_surface):
    closes = [24000.0, 24310.5]
    meta = {"symbol": "^NSEI", "shortName": "NIFTY 50", "currency": "INR", "exchangeTimezoneName": "Asia/Kolkata"}
    result = {"meta": meta, "timestamp": [1761955200, 1762041600], "indicators": {"quote": [{"close": closes}]}}
    payload = {"chart": {"result": [result]}}
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=payload)))
    result = markets.history("NIFTY", "1mo", client=client)
    assert "NIFTY 50" in result and "::blocks" not in result and "Put this" not in result
    assert list(text_surface.glob("*.json")) == []


def test_find_photos_lists_links_without_a_board(text_surface, monkeypatch):
    monkeypatch.setattr(photos, "find", lambda query, **kw: [{"url": "https://a.example/x.jpg", "caption": "X",
                                                              "source": "a.example"}])
    result = photos.find_photos({"query": "Lisbon"})
    assert "https://a.example/x.jpg" in result and "::blocks" not in result
    assert list(text_surface.glob("*.json")) == []


def test_a_comparison_chart_hides_its_change_chip(tmp_path, monkeypatch):
    monkeypatch.setattr(plugin_store, "default_root", lambda: tmp_path)
    board = markets._compare_board([
        {"name": "A", "sym": "A", "unit": "USD", "x": ["1", "2"], "y": [100.0, 110.0]},
        {"name": "B", "sym": "B", "unit": "USD", "x": ["1", "2"], "y": [50.0, 45.0]},
    ], "1mo")
    chart = next(b for b in board if b["type"] == "chart")
    assert chart["figure"] is False


def test_the_surface_noted_for_a_session_wins():
    surface.note_platform("s-cli", "cli")
    surface.note_platform("s-desk", "local")
    assert surface.can_draw(env(), session_id="s-cli") is False
    assert surface.can_draw(env(), session_id="s-desk") is True
    assert surface.can_draw(env(), session_id="s-unknown") is True


def test_the_nudge_hook_notes_the_surface():
    nudge = importlib.import_module("hermes_genui.hooks.visual_nudge")
    nudge.visual_nudge(user_message="hello", platform="telegram", session_id="s-tg")
    assert surface.can_draw(env(), session_id="s-tg") is False


def test_tools_use_the_session_they_run_in(tmp_path, monkeypatch):
    monkeypatch.setattr(plugin_store, "default_root", lambda: tmp_path)
    surface.note_platform("s-cli2", "cli")
    result = tools.show_blocks({"blocks": [{"type": "text", "text": "hi"}]}, session_id="s-cli2")
    assert "can't draw blocks" in result
    assert list(tmp_path.glob("*.json")) == []


def test_the_session_list_stays_small():
    for i in range(surface.MAX_SESSIONS + 50):
        surface.note_platform(f"bulk-{i}", "cli")
    assert len(surface._seen) <= surface.MAX_SESSIONS


# --- the Hermes phone apps (#4): a Desktop-labelled session, a "mobile" client on the turn ---------------------------

IPHONE = {"kind": "mobile", "name": "hermes-mobile-ios", "version": "1.0.0"}  # as the iPhone app announced itself


@pytest.mark.parametrize(("client", "phone"), [
    (IPHONE, True),
    ({"kind": "Mobile", "name": "hermes-mobile-android"}, True),
    ({"kind": "desktop", "name": "hermes-desktop"}, False),
    ({"kind": "webapp", "name": "hermes-webapp"}, False),
    ({"name": "some-client"}, False),  # a client that names no kind keeps drawing, as before
    ({}, False),
    (None, False),
])
def test_phone_turn(client, phone):
    assert surface.phone_turn(lambda: client) is phone


def test_phone_turn_is_false_when_hermes_cant_say():
    def broken():
        raise RuntimeError("no turn")
    assert surface.phone_turn(broken) is False
    assert surface.phone_turn() is False  # outside Hermes: no turn client to read


def test_a_phone_turn_draws_even_in_a_session_noted_as_text():
    assert surface.can_draw(env(HERMES_SESSION_PLATFORM="desktop"), client=lambda: IPHONE) is True
    surface.note_platform("phone-session", "cli")
    assert surface.can_draw(session_id="phone-session", client=lambda: IPHONE) is True
    assert surface.can_draw(session_id="phone-session", client=lambda: {}) is False


def nobody():
    return {}


def seen(**kinds):
    return lambda source: [{"kind": kind, "named": True, "idle": None} for kind in kinds.get(source, ())]


def test_the_client_that_sent_the_message_is_the_reader():
    everywhere = seen(session_viewers={"mobile"}, active_clients={"mobile"})
    assert surface.phone_reader("r1", client=lambda: IPHONE, connections=seen()) is True
    assert surface.phone_reader("r1", client=lambda: {"kind": "desktop"}, connections=everywhere) is False


def test_a_background_result_goes_to_the_client_the_chat_was_last_used_from():
    surface.note_client("r2", client=lambda: IPHONE)
    surface.note_client("r2", client=nobody)  # the background turn itself changes nothing
    assert surface.phone_reader("r2", client=nobody, connections=seen(session_viewers={"desktop"})) is True
    surface.note_client("r2", client=lambda: {"kind": "desktop"})
    assert surface.phone_reader("r2", client=nobody, connections=seen(session_viewers={"mobile"})) is False


@pytest.mark.parametrize(("kinds", "phone"), [
    ({"session_viewers": {"mobile"}}, True),
    ({"session_viewers": {"mobile", "desktop"}}, False),
    ({"session_viewers": {"desktop"}, "active_clients": {"mobile"}}, False),
    ({"active_clients": {"mobile"}}, True),
    ({"active_clients": {"mobile", "webapp"}}, False),
    ({"session_viewers": {""}, "active_clients": {""}}, False),  # a client that says nothing of itself
    ({}, False),
])
def test_with_no_client_known_the_open_apps_decide(kinds, phone):
    assert surface.phone_reader("r-unknown", client=nobody, connections=seen(**kinds)) is phone


def test_the_reader_is_unknown_outside_hermes_and_the_list_stays_small():
    assert surface.phone_reader("r-outside") is False
    for i in range(surface.MAX_SESSIONS + 50):
        surface.note_client(f"many-{i}", client=lambda: IPHONE)
    assert len(surface._clients) <= surface.MAX_SESSIONS


# --- Conduit: it names no kind to Hermes, so its connection's headers say which app it is ---------------------------

CONDUIT_PHONE = {"X-Conduit-Client": "conduit", "X-Conduit-Platform": "ios", "User-Agent": "Conduit/212 CFNetwork/3826"}
CONDUIT_DESKTOP = {"X-Conduit-Client": "conduit", "X-Conduit-Platform": "desktop", "User-Agent": "node"}


@pytest.mark.parametrize(("headers", "kind"), [
    (CONDUIT_PHONE, "mobile"),
    ({b"x-conduit-client": b"conduit", b"x-conduit-platform": b"ios"}, "mobile"),
    ({"X-Conduit-Client": "conduit", "User-Agent": "Conduit/212 CFNetwork/3826"}, "mobile"),  # says no platform
    (CONDUIT_DESKTOP, "desktop"),
    ({"X-Conduit-Client": "conduit", "User-Agent": "node"}, ""),
    ({"X-Conduit-Platform": "ios"}, ""),
    ({"User-Agent": "Mozilla/5.0 Electron/38"}, ""),
    (None, ""),
])
def test_app_kind(headers, kind):
    assert surface.app_kind(headers) == kind


def unnamed(*clients):
    return lambda source: [{"kind": kind, "named": False, "idle": idle} for kind, idle in clients]


def test_a_message_from_an_unnamed_phone_app_is_for_the_phone():
    open_on = unnamed(("desktop", 300.0), ("mobile", 0.2))  # just used on the phone, open on the desktop too
    surface.note_client("c1", client=nobody, connections=open_on)
    # The phone may be gone by the time the reply is ready.
    assert surface.phone_reader("c1", client=nobody, connections=lambda source: []) is True
    surface.note_client("c1", client=nobody, connections=unnamed(("desktop", 0.1), ("mobile", 60.0)))
    assert surface.phone_reader("c1", client=nobody, connections=open_on) is False


def test_an_unnamed_message_did_not_come_from_a_named_client():
    def both(source):
        return [{"kind": "desktop", "named": True, "idle": 0.0}, {"kind": "mobile", "named": False, "idle": 0.4}]
    surface.note_client("c2", client=nobody, connections=both)
    assert surface.phone_reader("c2", client=nobody, connections=both) is True


def test_a_background_result_is_not_taken_for_a_message(monkeypatch):
    surface.note_client("c3", client=lambda: {"kind": "desktop"})
    monkeypatch.setattr(surface, "_started_by_hermes", lambda: True)
    surface.note_client("c3", client=nobody, connections=unnamed(("mobile", 0.0)))
    assert surface.phone_reader("c3", client=nobody, connections=unnamed(("mobile", 0.0))) is False


def fake_hermes(monkeypatch, headers):
    """Hermes' own modules, as far as surface.py reads them: one connection that announced nothing."""
    socket = types.SimpleNamespace(connection_id="abc", _ws=types.SimpleNamespace(headers=headers))
    session = types.ModuleType("hermes_cli.plugin_session")
    session.session_viewers = lambda: [{"name": None, "kind": None, "idle_seconds": 0.1, "connection_id": "abc"}]
    session.active_clients = session.session_viewers
    session.turn_client = session.turn_origin = lambda: None
    session._turn_authority = lambda: types.SimpleNamespace(events={"t1": socket})
    package = types.ModuleType("hermes_cli")
    package.plugin_session = session
    monkeypatch.setitem(sys.modules, "hermes_cli", package)
    monkeypatch.setitem(sys.modules, "hermes_cli.plugin_session", session)
    return session


@pytest.mark.parametrize(("headers", "phone"), [(CONDUIT_PHONE, True), (CONDUIT_DESKTOP, False), ({}, False)])
def test_the_headers_are_read_from_the_live_connection(monkeypatch, headers, phone):
    fake_hermes(monkeypatch, headers)
    session_id = f"live-{phone}-{len(headers)}"
    surface.note_client(session_id)
    assert surface.phone_reader(session_id) is phone


def test_a_hermes_that_keeps_its_connections_elsewhere_only_costs_the_answer(monkeypatch):
    session = fake_hermes(monkeypatch, CONDUIT_PHONE)
    del session._turn_authority
    surface.note_client("live-changed")
    assert surface.phone_reader("live-changed") is False
