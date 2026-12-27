"""Which chat surface a tool is running for, so tools only build boards where they can be drawn.

Hermes tells a tool only its session id. The plugin's pre_llm_call hook (hooks/visual_nudge.py) is told the session's
platform each turn and notes it here, so tools can look it up. Without a note, Hermes's session variables are consulted.
A reader on a phone app gets each board as a page the app draws (see phone_reader and core/phone_page.py).
"""

import os
from collections.abc import Callable

# Surfaces that draw blocks: the Desktop app's local chat.
DRAWING = frozenset({"local", "desktop"})
MAX_SESSIONS = 500
# Client kinds that can't draw blocks themselves. The Hermes phone apps run sessions labelled like Desktop's ("desktop",
# "gui") but announce themselves on each turn as kind "mobile" (#4).
TEXT_CLIENTS = frozenset({"mobile"})

# Client kinds that draw a board from its tag.
TAG_CLIENTS = frozenset({"desktop", "webapp"})

_seen: dict[str, str] = {}
_clients: dict[str, str] = {}  # session id → the kind of client that last sent it a message

# Conduit names no kind to Hermes, but its connection says what it runs on: "ios" or "desktop". Its phone app draws a
# page and not a tag; its desktop app draws the tag with this plugin's own page half.
APP_HEADER, PLATFORM_HEADER = "x-conduit-client", "x-conduit-platform"
PHONE_PLATFORMS = frozenset({"ios", "android"})

CANT_DRAW = ("This chat surface can't draw blocks, so nothing was drawn. Write the answer as plain text and Markdown "
             "instead (a Markdown table works well for comparisons).")


def note_platform(session_id: str, platform: str) -> None:
    """Remember a session's platform (newest kept; the oldest dropped past MAX_SESSIONS)."""
    if not session_id or not platform:
        return
    _seen.pop(session_id, None)
    _seen[session_id] = platform.strip().lower()
    while len(_seen) > MAX_SESSIONS:
        _seen.pop(next(iter(_seen)))


def _session_env(name: str) -> str:
    """A Hermes session variable (set per turn by the gateway, CLI and Desktop), or the process environment."""
    try:
        from gateway.session_context import get_session_env  # only importable inside Hermes

        return get_session_env(name, "")
    except Exception:
        return os.environ.get(name, "")


def _turn_client() -> dict:
    """The client that sent this turn, as it announced itself to Hermes; {} outside Hermes or when it said nothing."""
    try:
        from hermes_cli.plugin_session import turn_client  # only importable inside Hermes; older Hermes lacks it

        client = turn_client()
    except Exception:
        return {}
    return client if isinstance(client, dict) else {}


def phone_turn(client: Callable[[], dict] | None = None) -> bool:
    """Whether this turn was sent from a client that can't draw blocks, such as the Hermes phone apps.

    {"kind": "mobile", "name": "hermes-mobile-ios"} → True;  {"kind": "desktop"} → False;  {} → False
    """
    try:
        found = (client or _turn_client)() or {}
    except Exception:
        return False
    return isinstance(found, dict) and str(found.get("kind") or "").strip().lower() in TEXT_CLIENTS


def app_kind(headers: object) -> str:
    """The kind of client behind a connection that named none, from the headers it was opened with; "" when they
    don't say.

    {"X-Conduit-Client": "conduit", "X-Conduit-Platform": "ios"} → "mobile";  the same with "desktop" → "desktop"
    {"X-Conduit-Client": "conduit", "User-Agent": "Conduit/212 CFNetwork/3826"} → "mobile" (an older phone build)
    {"User-Agent": "Mozilla/5.0"} → ""
    """
    try:
        found = {str(k.decode("latin-1") if isinstance(k, bytes) else k).lower():
                 str(v.decode("latin-1") if isinstance(v, bytes) else v).strip().lower() for k, v in headers.items()}
    except Exception:  # not headers at all
        return ""
    if not found.get(APP_HEADER):
        return ""
    platform = found.get(PLATFORM_HEADER, "")
    if platform:
        return "mobile" if platform in PHONE_PLATFORMS else "desktop"
    return "mobile" if "cfnetwork" in found.get("user-agent", "") else ""


def _connections(source: str) -> list[dict]:
    """The clients Hermes lists under `source`, each as {"kind", "named", "idle"}: "session_viewers" (this chat is open
    there) or "active_clients" (connected at all). `named` is whether the client told Hermes its kind itself; for one
    that didn't, the kind comes from its connection (app_kind). Empty outside Hermes, or when it has no such list."""
    try:
        from hermes_cli import plugin_session  # only importable inside Hermes

        listed = [c for c in getattr(plugin_session, source)() if isinstance(c, dict)]
    except Exception:
        return []
    out = []
    for client in listed:
        kind = str(client.get("kind") or "").strip().lower()
        out.append({"kind": kind or app_kind(_headers_of(client.get("connection_id"))), "named": bool(kind),
                    "idle": client.get("idle_seconds")})
    return out


def _headers_of(connection_id: object) -> object:
    """The headers a live connection was opened with; None when it can't be found. Hermes has no call for this, so it
    reads the gateway's own list, and any change there only costs the answer."""
    try:
        from hermes_cli.plugin_session import _turn_authority

        for transport_id, transport in list(_turn_authority().events.items()):
            presence = getattr(transport, "client_presence", None)
            if connection_id and connection_id in (transport_id, getattr(transport, "connection_id", None),
                                                   getattr(presence, "connection_id", None)):
                return transport._ws.headers
    except Exception:
        pass
    return None


def _started_by_hermes() -> bool:
    """Whether Hermes itself started this turn (a background job's result), so no client sent it."""
    try:
        from hermes_cli.plugin_session import turn_origin  # only importable inside Hermes; older Hermes lacks it

        return bool(turn_origin())
    except Exception:
        return False


def _unnamed_sender(connections: Callable[[str], list[dict]] | None = None) -> str:
    """The kind of client that sent this turn when it named none: of the unnamed ones with this chat open, the one used
    last. "" when none of them can be told."""
    known = [c for c in (connections or _connections)("session_viewers") if not c["named"] and c["kind"]]
    known.sort(key=lambda c: c["idle"] if isinstance(c["idle"], (int, float)) else float("inf"))
    return known[0]["kind"] if known else ""


def note_client(session_id: str, client: Callable[[], dict] | None = None,
                connections: Callable[[str], list[dict]] | None = None) -> None:
    """Remember what kind of client a session's message came from. A turn no client sent changes nothing."""
    try:
        kind = str(((client or _turn_client)() or {}).get("kind") or "").strip().lower()
        if not kind and not _started_by_hermes():
            kind = _unnamed_sender(connections)
    except Exception:
        return
    if not session_id or not kind:
        return
    _clients.pop(session_id, None)
    _clients[session_id] = kind
    while len(_clients) > MAX_SESSIONS:
        _clients.pop(next(iter(_clients)))


def phone_reader(session_id: str = "", client: Callable[[], dict] | None = None,
                 connections: Callable[[str], list[dict]] | None = None) -> bool:
    """Whether this turn's reply is for a phone app that draws a page and not a tag: Hermes' own, or Conduit's.

    The client that sent the message decides. A background job's result is sent by no client, and some clients name no
    kind, so then: the client the chat was last used from (note_client); else who has the chat open; else who is
    connected at all. A page also draws in Hermes Desktop, while a tag is only text on a phone, so a wrong guess for
    the phone costs little.

    sent from a phone → True;  sent from Desktop → False;  no client, chat last used from a phone → True
    no client, chat open on a phone and in Desktop → False;  nothing known → False
    """
    if phone_turn(client):
        return True
    try:
        if ((client or _turn_client)() or {}).get("kind"):
            return False
    except Exception:
        return False
    if session_id in _clients:
        return _clients[session_id] in TEXT_CLIENTS
    for source in ("session_viewers", "active_clients"):
        found = {c["kind"] for c in (connections or _connections)(source)}
        if found & TAG_CLIENTS:
            return False
        if found & TEXT_CLIENTS:
            return True
    return False


def can_draw(getenv: Callable[[str], str] | None = None, session_id: str = "",
             client: Callable[[], dict] | None = None) -> bool:
    """Whether this turn's surface draws blocks. An unknown surface keeps drawing (the behaviour before this check).

    sent from a phone app → True (as a page);  noted "cli" → False;  noted "local" → True;
    else platform "telegram" → False;  source "desktop" → True;  nothing known → True
    """
    if phone_turn(client):
        return True
    if session_id in _seen:
        return _seen[session_id] in DRAWING
    get = getenv or _session_env
    known = [v.strip().lower() for v in (get("HERMES_PLATFORM"), get("HERMES_SESSION_PLATFORM"),
                                          get("HERMES_SESSION_SOURCE")) if v and v.strip()]
    if not known:
        return True
    return any(v in DRAWING for v in known)
