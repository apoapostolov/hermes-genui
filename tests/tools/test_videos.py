"""Videos on a board are asked about before it is stored: a made-up link goes back to the model, a real one is stored
with what the site calls it. No real network: every client is an httpx.MockTransport."""

import importlib
import json

import httpx
import pytest

from conftest import load_plugin_package

load_plugin_package()
videos = importlib.import_module("hermes_genui.tools.videos")
video = importlib.import_module("hermes_genui.blocks.video")
check = importlib.import_module("hermes_genui.core.check")
store = importlib.import_module("hermes_genui.core.store")
show = importlib.import_module("hermes_genui.tools.show_blocks")
REAL_CLIENT = videos.new_client  # conftest.py puts one that reaches nothing in its place for every test

REAL, MADE_UP, KEPT_HOME = "aqz-KE-bpKQ", "AAAAAAAAAAA", "BBBBBBBBBBB"
BUNNY = {"title": "Big Buck\nBunny", "author_name": "Blender", "width": 200, "height": 113,
         "thumbnail_url": "https://i.ytimg.com/vi/x/hqdefault.jpg"}


def clip(address: str, **more) -> dict:
    return {"type": "video", "url": address, **more}


@pytest.fixture
def sites(monkeypatch):
    """YouTube and Vimeo as the tests need them; the addresses they were asked about are kept in the list."""
    asked: list[tuple[str, str]] = []

    def answer(request: httpx.Request) -> httpx.Response:
        address = request.url.params["url"]
        asked.append((request.url.host, address))
        if MADE_UP in address:
            return httpx.Response(404, text="Not Found")
        if KEPT_HOME in address:
            return httpx.Response(401, text="Unauthorized")
        if "busy" in address or "/500" in address:
            return httpx.Response(500)
        if "vimeo" in address:
            return httpx.Response(200, json={"title": "Player", "author_name": "Vimeo", "width": 480, "height": 270,
                                             "thumbnail_url": f"https://i.vimeocdn.com/video/1.jpg?w={request.url.params.get('width')}"})
        return httpx.Response(200, json=BUNNY)

    monkeypatch.setattr(videos, "new_client", lambda: httpx.Client(transport=httpx.MockTransport(answer)))
    return asked


@pytest.fixture
def store_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "default_root", lambda: tmp_path)
    return tmp_path


@pytest.mark.parametrize(("address", "plays"), [
    (f"https://www.youtube.com/watch?v={REAL}&list=PL1", ("youtube", f"https://www.youtube.com/watch?v={REAL}")),
    (f" https://youtu.be/{REAL}?t=30 ", ("youtube", f"https://www.youtube.com/watch?v={REAL}")),
    (f"https://m.youtube.com/live/{REAL}", ("youtube", f"https://www.youtube.com/watch?v={REAL}")),
    (f"https://www.youtube-nocookie.com/embed/{REAL}", ("youtube", f"https://www.youtube.com/watch?v={REAL}")),
    (f"https://www.youtube.com/shorts/{REAL}", ("youtube", f"https://www.youtube.com/shorts/{REAL}")),
    ("https://vimeo.com/76979871", ("vimeo", "https://vimeo.com/76979871")),
    ("https://vimeo.com/channels/staff/76979871", ("vimeo", "https://vimeo.com/76979871")),
    ("https://player.vimeo.com/video/76979871?h=8272103f6e", ("vimeo", "https://vimeo.com/76979871/8272103f6e")),
    (f"HTTPS://youtu.be/{REAL}", ("youtube", f"https://www.youtube.com/watch?v={REAL}")),
    ("https://vimeo.com/76979871?h=&h=8272103f6e", ("vimeo", "https://vimeo.com/76979871")),
    ("https://x.org/a/tide.MP4?k=1", ("file", "https://x.org/a/tide.MP4?k=1")),
])
def test_what_an_address_plays(address, plays):
    assert video.video_at(address) == plays
    assert check.check_blocks([clip(address)]) == []


@pytest.mark.parametrize("address", [
    "https://www.youtube.com/@NASA", "https://www.youtube.com/playlist?list=PL1", "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/results?search_query=tides", f"http://youtu.be/{REAL}", "http://x.org/tide.mp4",
    f"https://youtube.com.evil.org/watch?v={REAL}", "https://vimeo.com/staff", "https://x.org/page", "file:///a.mp4",
    "javascript:alert(1)//.mp4", "https://[bad/x.mp4", "", None, 7,
    # A browser reads these as another host, or as no address at all.
    f"https://evil.example\\@youtube.com/watch?v={REAL}", f"https://youtu.be:99999/{REAL}",
    "https://:443/a.mp4", f"https://www.youtube.com/watch?v=&v={REAL}",
])
def test_an_address_that_is_no_video_is_refused(address):
    assert video.video_at(address) is None
    assert check.check_blocks([clip(address)]) == [f"0.url: {video.NEEDS_URL}"]


def test_start_is_a_number_of_seconds():
    assert check.check_blocks([clip(f"https://youtu.be/{REAL}", start=90)]) == []
    for start in ("1:30", -1, 90000, True):
        assert check.check_blocks([clip(f"https://youtu.be/{REAL}", start=start)]) == [
            "0.start: start is a number of seconds, like 90"]


def test_in_text_a_video_is_a_link():
    link = f"https://youtu.be/{REAL}"
    assert video.text_video(clip(link, title="The tide", caption="Watch the far side.")) == (
        f"▶ [The tide]({link}) — Watch the far side.")
    assert video.text_video(clip(link)) == f"▶ [Watch the video]({link})"
    assert video.text_video(clip("https://x.org/page")) == ""


@pytest.mark.parametrize(("address", "leads_to"), [
    (f"https://youtu.be/{REAL}?t=5", f"https://www.youtube.com/watch?v={REAL}&t=90s"),
    (f"https://www.youtube.com/shorts/{REAL}", f"https://www.youtube.com/shorts/{REAL}?t=90s"),
    ("https://vimeo.com/76979871", "https://vimeo.com/76979871#t=90s"),
    ("https://x.org/tide.mp4#t=10", "https://x.org/tide.mp4#t=90"),
])
def test_in_text_the_link_starts_where_the_video_does(address, leads_to):
    assert video.text_video(clip(address, start=90)) == f"▶ [Watch the video]({leads_to})"


def test_a_real_video_is_stored_with_what_the_site_calls_it(sites):
    before = [clip(f"https://youtu.be/{REAL}", title="Mine")]
    blocks, problems, said = videos.look_up(before)
    assert problems == []
    assert blocks == [clip(f"https://youtu.be/{REAL}", title="Mine", name="Big Buck Bunny", by="Blender", ratio=1.77)]
    assert said == ['"Big Buck Bunny" by Blender']
    assert before == [clip(f"https://youtu.be/{REAL}", title="Mine")]  # the caller's own blocks are left alone


def test_vimeo_gives_its_picture_and_youtube_does_not(sites):
    blocks, _, _ = videos.look_up([clip("https://vimeo.com/76979871"), clip(f"https://youtu.be/{REAL}")])
    # Asked for no width, Vimeo gives a picture of 295 px, which a slide on the full screen makes a blur.
    assert blocks[0]["poster"] == "https://i.vimeocdn.com/video/1.jpg?w=1280"
    assert "poster" not in blocks[1]


def test_videos_on_slides_and_in_notes_are_found_and_each_is_asked_about_once(sites):
    made_up, real = clip(f"https://youtu.be/{MADE_UP}"), clip(f"https://youtu.be/{REAL}")
    board = [
        {"type": "story", "title": "T", "slides": [{"title": "A"}, {"title": "B", "children": [real, made_up]}]},
        {"type": "notes", "title": "T", "sections": [
            {"title": "A", "text": "x", "children": [made_up]}, {"title": "B", "text": "y"}]},
        {"type": "row", "children": [real]},
    ]
    _, problems, said = videos.look_up(board)
    assert [p.split(":", 1)[0] for p in problems] == ["0.slides.1.children.1.url", "1.sections.0.children.0.url"]
    assert all("YouTube has no such video" in p for p in problems)
    assert said == ['"Big Buck Bunny" by Blender']
    assert len(sites) == 2


def test_a_video_its_owner_keeps_to_youtube_is_refused_with_what_to_do(sites):
    _, [problem], _ = videos.look_up([clip(f"https://youtu.be/{KEPT_HOME}")])
    assert "can't be played outside YouTube" in problem and "link block" in problem


def test_a_site_that_does_not_answer_stops_nothing(sites):
    board = [clip("https://vimeo.com/500")]
    assert videos.look_up(board) == (board, [], [])


def test_what_a_model_says_a_site_said_is_taken_off(sites):
    made_up = {"name": "NASA's own", "by": "NASA", "ratio": 1, "poster": "https://i.vimeocdn.com/other.jpg"}
    assert videos.look_up([clip("https://vimeo.com/500", title="Mine", **made_up)])[0] == [
        clip("https://vimeo.com/500", title="Mine")]
    assert videos.look_up([clip("https://x.org/a.mp4", title="Mine", **made_up)])[0] == [
        clip("https://x.org/a.mp4", title="Mine")]


def test_a_video_taken_down_since_does_not_refuse_the_page_it_is_on(sites):
    gone = clip(f"https://youtu.be/{MADE_UP}")
    kept = videos.addresses_in([{"type": "row", "children": [gone]}, {"type": "text", "text": "x"}])
    assert videos.look_up([gone], kept) == ([gone], [], [])
    assert videos.look_up([gone])[1]
    assert videos.addresses_in(None) == frozenset()


def test_with_no_network_the_board_is_kept_as_written():
    board = [clip(f"https://youtu.be/{REAL}")]
    assert videos.look_up(board) == (board, [], [])


def test_a_file_is_never_asked_for(sites):
    board = [clip("https://10.0.0.5/tide.mp4")]
    assert videos.look_up(board) == (board, [], [])
    assert sites == []


@pytest.mark.parametrize("body", ["not json", "[]", '{"title": 7, "width": "x", "thumbnail_url": "https://e.org/p.jpg"}'])
def test_an_odd_answer_adds_nothing(monkeypatch, body):
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, text=body)))
    assert not videos.ask(client, "vimeo", "https://vimeo.com/1")


def test_show_blocks_refuses_a_made_up_video_and_stores_nothing(sites, store_dir):
    answer = show.show_blocks({"blocks": [clip(f"https://youtu.be/{MADE_UP}")]})
    assert answer.startswith("Not drawn.") and "0.url: YouTube has no such video" in answer
    assert not list(store_dir.rglob("*.json"))


def test_show_blocks_tells_the_model_what_its_link_leads_to(sites, store_dir):
    answer = show.show_blocks({"blocks": [clip(f"https://youtu.be/{REAL}")]})
    assert answer.startswith('The video on this board is "Big Buck Bunny" by Blender. If that is not what you meant')
    tag = answer.splitlines()[-1]
    assert tag.startswith('::blocks{id="')
    assert json.loads(json.dumps(store.load(tag[13:-2])))[0]["name"] == "Big Buck Bunny"


@pytest.mark.parametrize(("name", "value"), [("NO_PROXY", "localhost,[::1]"), ("NO_PROXY", "fd00::/8"),
                                             ("HTTPS_PROXY", "junk://proxy")])
def test_proxy_settings_that_cannot_be_read_stop_nothing(monkeypatch, name, value):
    """httpx reads the machine's proxy settings as a client is made, and raises over one it can't read. That is a site
    that does not answer: the board is drawn as it was written."""
    for each in ("NO_PROXY", "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY"):
        monkeypatch.delenv(each, raising=False)
        monkeypatch.delenv(each.lower(), raising=False)
    monkeypatch.setenv(name, value)
    monkeypatch.setattr(videos, "new_client", REAL_CLIENT)
    with pytest.raises((httpx.InvalidURL, ValueError)):
        videos.new_client()
    written = [clip(f"https://youtu.be/{REAL}", title="The tide")]
    assert videos.look_up(written) == (written, [], [])
