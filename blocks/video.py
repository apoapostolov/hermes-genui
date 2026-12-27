"""video: a YouTube or Vimeo video, or a video file, that plays where it stands: in a reply, on a story's slide, in a
note. Nothing of it plays or loads its player until the reader presses play (web/src/blocks/video). Whether the video
is really there is asked before the board is stored (tools/videos.py): a model's memory for video links is poor."""

import re
from urllib.parse import parse_qs, urlsplit

from .common import first_of, has_text, is_number, md_link, safe_text, safe_url

URL_FIELDS = ("url", "src", "link")
CAPTION_MAX = 240
FILE = re.compile(r"\.(mp4|m4v|webm|mov|ogv)$", re.IGNORECASE)
YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{11}")
YOUTUBE_HOSTS = {"youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"}
# The parts of a YouTube address that come before a video's id: youtube.com/shorts/<id>.
YOUTUBE_PATHS = {"embed", "shorts", "live", "v"}
NEEDS_URL = ("video needs url: one YouTube or Vimeo video (not a channel, a playlist or a search), or an https .mp4 or "
             ".webm file")


def video_url(block: dict) -> str | None:
    """The address a video block gives, whichever of its fields holds it: {"src": " https://youtu.be/x "} →
    "https://youtu.be/x";  {} → None"""
    return next((block[k].strip() for k in URL_FIELDS if has_text(block.get(k))), None)


def video_at(url: object) -> tuple[str, str] | None:
    """What an address plays: where it is ("youtube", "vimeo", "file") and its own plain address there; None when it is
    no video. The page reads addresses the same way (web/src/blocks/video/link.ts).

    "https://youtu.be/aqz-KE-bpKQ?t=30" → ("youtube", "https://www.youtube.com/watch?v=aqz-KE-bpKQ")
    "https://vimeo.com/76979871" → ("vimeo", "https://vimeo.com/76979871")
    "https://vimeo.com/76979871/8272103f6e" (unlisted) → ("vimeo", "https://vimeo.com/76979871/8272103f6e")
    "https://x.org/tide.mp4" → ("file", "https://x.org/tide.mp4")
    "https://www.youtube.com/@NASA" → None;  "http://x.org/tide.mp4" → None
    """
    url = url.strip() if isinstance(url, str) else None
    # A browser reads a backslash as a slash, so it would find another host than Python does.
    if not url or not url.lower().startswith("https://") or "\\" in url:
        return None
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower().removeprefix("www.")
        _ = parts.port  # a port that can't be raises here; a browser takes no such address
    except ValueError:
        return None
    if not host:
        return None
    path = [piece for piece in parts.path.split("/") if piece]
    if host == "youtu.be" or host in YOUTUBE_HOSTS:
        found = ""
        if host == "youtu.be":
            found = path[0] if path else ""
        elif path[:1] == ["watch"]:
            found = parse_qs(parts.query, keep_blank_values=True).get("v", [""])[0]
        elif len(path) > 1 and path[0] in YOUTUBE_PATHS:
            found = path[1]
        if not YOUTUBE_ID.fullmatch(found):
            return None
        # A short keeps its own address: asked by the other one, YouTube says it is as wide as any video.
        if path[0] == "shorts":
            return "youtube", f"https://www.youtube.com/shorts/{found}"
        return "youtube", f"https://www.youtube.com/watch?v={found}"
    if host in ("vimeo.com", "player.vimeo.com"):
        at = next((i for i, piece in enumerate(path) if re.fullmatch(r"[0-9]+", piece)), None)
        if at is None:
            return None
        key = path[at + 1] if len(path) > at + 1 else parse_qs(parts.query, keep_blank_values=True).get("h", [""])[0]
        plain = f"https://vimeo.com/{path[at]}"
        return "vimeo", f"{plain}/{key}" if re.fullmatch(r"[0-9a-f]+", key) else plain
    if FILE.search(parts.path):
        return "file", url
    return None


def check_video(block: dict, path: str) -> list[tuple[str, str]]:
    """One video by its address, and perhaps the second to start at.

    {"url": "https://youtu.be/aqz-KE-bpKQ", "start": 30} → []
    {"url": "https://www.youtube.com/@NASA"} → "video needs url: ...";  {"url": ..., "start": "1:30"} → "start is ..."
    """
    problems = []
    if video_at(video_url(block)) is None:
        problems.append((f"{path}.url", NEEDS_URL))
    start = block.get("start")
    if start is not None and not (is_number(start) and 0 <= start < 86400):
        problems.append((f"{path}.start", "start is a number of seconds, like 90"))
    return problems


def link_of(block: dict, found: tuple[str, str]) -> str:
    """Where a video's link leads: its address as written, or, when the block says where to start, there.

    {"url": "https://youtu.be/aqz-KE-bpKQ", "start": 90} → "https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=90s"
    {"url": "https://x.org/tide.mp4", "start": 90} → "https://x.org/tide.mp4#t=90"
    """
    site, plain = found
    start = block.get("start")
    if not (is_number(start) and start >= 1):
        return video_url(block) or ""
    if site == "youtube":
        return f"{plain}{'&' if '?' in plain else '?'}t={int(start)}s"
    return f"{plain.split('#')[0]}#t={int(start)}{'s' if site == 'vimeo' else ''}"


def text_video(block: dict) -> str:
    """The video as a link, for where nothing plays: {"title": "The tide", "url": "https://youtu.be/x..."} →
    "▶ [The tide](https://youtu.be/x...)", with its caption after it."""
    found = video_at(video_url(block))
    if found is None:
        return ""
    label = first_of(block, "title", "name") or "Watch the video"
    line = f"▶ {md_link(label, safe_url(link_of(block, found), https_only=True))}"
    caption = safe_text(block.get("caption"), CAPTION_MAX)
    return f"{line} — {caption}" if caption else line
