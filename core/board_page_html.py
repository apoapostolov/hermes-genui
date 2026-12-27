"""Produce a self-contained page from a validated board snapshot.

The caller supplies a trusted compiled renderer and expected digest.
Only an explicit trusted photo permission may change the policy.
No credentials, resource URLs, or host bootstrap scripts are accepted.

The returned policy is used both inside the document and, by the
eventual HTTP route, as a Content-Security-Policy response header.
Host sandboxing and bridge authorization remain separate requirements.
"""

import base64
import hashlib
import html
import json
from typing import NamedTuple

from .board_page_snapshot import BoardSnapshot, SnapshotConflict, _current_version, _validate_json

# Conservative decimal limit for the smallest supported host.
MAX_PAGE_BYTES = 4_000_000


class PageUnavailable(RuntimeError):
    """A valid self-contained page could not be produced."""


class BoardPage(NamedTuple):
    html: bytes
    csp: str


def _verified_renderer(
    renderer: bytes,
    expected_sha256: str,
) -> bytes:
    """Verify identity and safe inline embedding without rewriting JS."""

    if not isinstance(renderer, bytes):
        raise PageUnavailable("Renderer unavailable")

    if not renderer or len(renderer) > MAX_PAGE_BYTES:
        raise PageUnavailable("Renderer unavailable")

    actual = hashlib.sha256(renderer).hexdigest()

    if actual != expected_sha256:
        raise PageUnavailable("Renderer integrity mismatch")

    try:
        text = renderer.decode("utf-8", errors="strict")
    except UnicodeDecodeError:
        raise PageUnavailable("Invalid renderer encoding") from None

    lowered = renderer.lower()

    # HTML parsing must preserve the exact executable bytes.
    # Reject script termination, escaped-script parser transitions,
    # and characters subject to HTML input-stream normalization.
    if (
        not text.strip()
        or renderer.startswith(b"\xef\xbb\xbf")
        or b"\r" in renderer
        or b"\x00" in renderer
        or b"</script" in lowered
        or b"<!--" in renderer
    ):
        raise PageUnavailable("Unsafe inline renderer")

    return renderer


def _json_payload(value: object, *, state: bool) -> bytes:
    """Encode JSON as raw script-element data, never executable markup."""

    try:
        _validate_json(value, state=state)

        text = json.dumps(
            value,
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
        )

        # Script elements are raw text: HTML entity escaping is not
        # the right encoding. A JSON escape preserves the original
        # character after JSON.parse while preventing HTML end tags.
        return (
            text.replace("<", "\\u003c")
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
            .encode("utf-8", errors="strict")
        )

    except (ValueError, TypeError, RecursionError):
        raise PageUnavailable("Invalid page data") from None


def _policy(renderer: bytes, *, remote_images: bool = False) -> str:
    digest = base64.b64encode(
        hashlib.sha256(renderer).digest()
    ).decode("ascii")

    return "; ".join((
        "default-src 'none'",
        f"script-src 'sha256-{digest}'",
        "style-src 'unsafe-inline'",
        "connect-src 'none'",
        # data: is a picture that is already in the page (a drawing); it asks nothing of any network.
        "img-src https: data:" if remote_images else "img-src data:",
        "object-src 'none'",
        "frame-src 'none'",
        "worker-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
    ))


def render_page(
    snapshot: BoardSnapshot,
    *,
    renderer: bytes,
    expected_sha256: str,
    remote_images: bool = False,
) -> BoardPage:
    """Return deterministic UTF-8 HTML and its matching CSP."""

    if (
        type(remote_images) is not bool
        or not isinstance(snapshot, BoardSnapshot)
        or type(snapshot.board_version) is not int
        or not isinstance(snapshot.state, dict)
        or not isinstance(snapshot.board, (list, dict))
    ):
        raise PageUnavailable("Unsupported page snapshot")

    try:
        actual_version = _current_version(snapshot.board)
    except SnapshotConflict:
        raise PageUnavailable("Unsupported page snapshot") from None
    if snapshot.board_version != actual_version or (actual_version > 1 and snapshot.state):
        raise PageUnavailable("Unsupported page snapshot")

    executable = _verified_renderer(
        renderer, expected_sha256,
    )

    board_data = _json_payload(
        snapshot.board, state=False,
    )

    state_data = _json_payload(
        {
            "boardVersion": snapshot.board_version,
            "current": True,
            "state": snapshot.state,
        },
        state=True,
    )

    csp = _policy(executable, remote_images=remote_images)

    escaped_policy = html.escape(csp, quote=True)

    photo_marker = ' data-remote-images="1"' if remote_images else ""
    head = (
        '<!doctype html>\n'
        '<html lang="en">\n'
        '<head>\n'
        '<meta charset="utf-8">\n'
        '<meta http-equiv="Content-Security-Policy" '
        f'content="{escaped_policy}">\n'
        '<meta name="viewport" '
        'content="width=device-width, initial-scale=1">\n'
        '<meta name="referrer" content="no-referrer">\n'
        '<title>GenUI board</title>\n'
        '</head>\n'
        '<body>\n'
        f'<div id="hb-standalone-root"{photo_marker}></div>\n'
    ).encode()

    document = b"".join((
        head,
        b'<script id="hb-standalone-data" type="application/json">',
        board_data,
        b'</script>\n',
        b'<script id="hb-standalone-state" type="application/json">',
        state_data,
        b'</script>\n',
        b'<script>',
        executable,
        b'</script>\n',
        b'</body>\n</html>\n',
    ))

    if len(document) > MAX_PAGE_BYTES:
        raise PageUnavailable("Standalone page exceeds size limit")

    return BoardPage(
        html=document,
        csp=csp,
    )
