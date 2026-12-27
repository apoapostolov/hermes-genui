"""Asks YouTube and Vimeo whether the videos on a board are there, before it is stored. Models write video links from
memory, and most of those lead nowhere, or to another video. Both sites answer a plain question about one video (oEmbed,
no key): is it there, may it be played on another page, what is it called. A link that leads nowhere goes back to the
model; the real title goes back too, so it can see when a link that works is not the video it meant.

Only the video's address is sent. A site that does not answer stops nothing: the board is drawn as it was written."""

import copy
from concurrent.futures import ThreadPoolExecutor

import httpx

from ..blocks.common import is_number, one_line
from ..blocks.video import video_at, video_url
from ..core.check import child_lists
from .photos.safety import HEADERS

ASK = {"youtube": "https://www.youtube.com/oembed", "vimeo": "https://vimeo.com/api/oembed.json"}
# Vimeo's picture comes as wide as the player that is asked for; asked for none, it is 295 px wide.
WANTS = {"vimeo": {"width": "1280"}}
SITE = {"youtube": "YouTube", "vimeo": "Vimeo"}
TIMEOUT = 4.0
# More videos than this on one board are not asked about: it would keep the reader waiting.
MOST_ASKED = 12
NAME_MAX, BY_MAX = 100, 60
# Where Vimeo keeps its pictures. (YouTube's are found from the video's id, on the page.)
VIMEO_PICTURES = "https://i.vimeocdn.com/"
# What only the site may say of its video. A model's own is taken off: the page would show it as the site's word.
FACTS = ("name", "by", "ratio", "poster")


def new_client() -> httpx.Client:
    return httpx.Client(timeout=TIMEOUT, headers=HEADERS)


def videos_in(blocks: list, path: str = "") -> list[tuple[str, dict]]:
    """Every video on a board with where it is, on slides and in notes too: [story with a video on slide 2] →
    [("0.slides.1.children.0", the video)]"""
    found = []
    for i, block in enumerate(blocks):
        if not isinstance(block, dict):
            continue
        here = f"{path}{i}"
        if block.get("type") == "video":
            found.append((here, block))
        for where, children in child_lists(block):
            found += videos_in(children, f"{here}.{where}.")
    return found


def ask(client: httpx.Client, site: str, address: str) -> dict | str | None:
    """What a site says of one video: its facts, or why it can't be used, or None when the site gave no clear answer.

    a video that is there → {"name": "Big Buck Bunny", "by": "Blender", "ratio": 1.778}
    no such video → "YouTube has no such video ...";  one its owner keeps to YouTube → "... can't be played here ..."
    a timeout, a 429, a 500 → None
    """
    try:
        answer = client.get(ASK[site], params={"url": address, "format": "json", **WANTS.get(site, {})})
    except httpx.HTTPError:
        return None
    if answer.status_code in (400, 404):
        return (f"{SITE[site]} has no such video. Use only a link the user gave you or a search returned, never one "
                "from memory; with none, leave the video out")
    if answer.status_code in (401, 403):
        return f"this video can't be played outside {SITE[site]} (its owner's choice): use a link block for it instead"
    if answer.status_code != 200:
        return None
    try:
        said = answer.json()
    except ValueError:
        return None
    if not isinstance(said, dict):
        return None
    facts: dict = {"name": one_line(said.get("title"), NAME_MAX), "by": one_line(said.get("author_name"), BY_MAX)}
    width, height = said.get("width"), said.get("height")
    if is_number(width) and is_number(height) and width > 0 and height > 0:
        facts["ratio"] = round(width / height, 3)
    picture = said.get("thumbnail_url")
    if site == "vimeo" and isinstance(picture, str) and picture.startswith(VIMEO_PICTURES):
        facts["poster"] = picture
    return {field: value for field, value in facts.items() if value}


def addresses_in(blocks: object) -> frozenset:
    """Each video on a board as video_at reads it: [a video, a text] → {("youtube", "https://www.youtube.com/...")}"""
    if not isinstance(blocks, list):
        return frozenset()
    return frozenset(filter(None, (video_at(video_url(block)) for _, block in videos_in(blocks))))


def look_up(blocks: list, kept: frozenset = frozenset()) -> tuple[list, list[str], list[str]]:
    """The blocks with each video's facts beside its link, the problems, and a line per video for the model.

    [{"type": "video", "url": "https://youtu.be/aqz-KE-bpKQ"}] → ([the same with name, by, ratio], [], ['"Big Buck
    Bunny" by Blender'])
    a made-up link → (the blocks, ["0.url: YouTube has no such video ..."], [])
    `kept`: videos already on the page being filled again (addresses_in). One that has since been taken down is no
    reason to refuse the page's new data.
    """
    if not videos_in(blocks):
        return blocks, [], []
    blocks = copy.deepcopy(blocks)
    waiting: dict[tuple[str, str], list[tuple[str, dict]]] = {}
    for where, block in videos_in(blocks):
        found = video_at(video_url(block))
        for fact in FACTS:
            block.pop(fact, None)
        if found and found[0] in ASK:
            waiting.setdefault(found, []).append((where, block))
    asked = list(waiting)[:MOST_ASKED]
    if not asked:
        return blocks, [], []
    try:
        client = new_client()
    except (httpx.InvalidURL, ValueError, ImportError):
        # httpx reads the machine's proxy settings here and raises over one it can't use (NO_PROXY=[::1], a SOCKS proxy
        # without its package). No site can be asked, which is the same as none answering.
        return blocks, [], []
    with client, ThreadPoolExecutor(max_workers=len(asked)) as pool:
        answers = list(pool.map(lambda one: ask(client, *one), asked))
    problems, said = [], []
    for one, answer in zip(asked, answers, strict=True):
        if isinstance(answer, str):
            if one in kept:
                continue
            problems += [f"{where}.url: {answer}" for where, _ in waiting[one]]
        elif answer:
            for _, block in waiting[one]:
                block.update(answer)
            if "name" in answer:
                said.append(f'"{answer["name"]}"' + (f' by {answer["by"]}' if "by" in answer else ""))
    return blocks, problems, said
