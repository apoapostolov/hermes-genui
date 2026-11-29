"""A board drawn this turn whose tag never reached the reply gets the tag added (#42 evals: Qwen and Gemma sometimes
drew a board and then replied without its tag, so the user saw nothing)."""

import importlib

import pytest

from conftest import load_plugin_package

load_plugin_package()
show_blocks = importlib.import_module("hermes_genui.tools.show_blocks")
text_fallback = importlib.import_module("hermes_genui.hooks.text_fallback")
visual_nudge = importlib.import_module("hermes_genui.hooks.visual_nudge")
plugin_store = importlib.import_module("hermes_genui.core.store")

TEXT = {"type": "text", "text": "hi"}


@pytest.fixture(autouse=True)
def store_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(plugin_store, "default_root", lambda: tmp_path)
    return tmp_path


def draw(session: str) -> str:
    result = show_blocks.show_blocks({"blocks": [TEXT]}, session_id=session)
    return result.strip().splitlines()[-1]


def test_a_reply_without_the_tag_gets_it_added():
    tag = draw("s1")
    out = text_fallback.text_only(response_text="Here is your plan.", platform="local", session_id="s1")
    assert out == f"Here is your plan.\n\n{tag}"


def test_a_reply_with_the_tag_is_left_alone():
    tag = draw("s2")
    assert text_fallback.text_only(response_text=f"Plan:\n\n{tag}", platform="local", session_id="s2") is None


def test_only_the_last_board_is_added_and_none_if_any_tag_was_pasted():
    first, last = draw("s3"), draw("s3")
    assert text_fallback.text_only(response_text="Done.", platform="local", session_id="s3") == f"Done.\n\n{last}"
    first, last = draw("s4"), draw("s4")
    assert text_fallback.text_only(response_text=f"See:\n\n{first}", platform="local", session_id="s4") is None


def test_each_board_is_added_once_and_a_new_message_starts_afresh():
    draw("s5")
    text_fallback.text_only(response_text="One.", platform="local", session_id="s5")
    assert text_fallback.text_only(response_text="Two.", platform="local", session_id="s5") is None
    draw("s6")
    visual_nudge.visual_nudge(user_message="next question", platform="local", session_id="s6")
    assert text_fallback.text_only(response_text="Answer.", platform="local", session_id="s6") is None


def test_other_sessions_are_not_touched():
    draw("s7")
    assert text_fallback.text_only(response_text="Hello.", platform="local", session_id="other") is None


def test_a_photo_board_from_find_photos_gets_its_tag_back(monkeypatch):
    # find_photos draws a ready board of its own; GLM-5.3 Flash once forgot to paste its tag, and the photos never
    # showed. Its board now joins the same safety net as show_blocks's.
    photos = importlib.import_module("hermes_genui.tools.photos")
    found = [{"url": "https://img.example.com/kyoto.jpg", "caption": "Kiyomizu-dera", "source": "img.example.com"}]
    monkeypatch.setattr(photos, "find", lambda query, **kw: found)
    tag = photos.find_photos({"query": "Kyoto temples"}, session_id="p1").strip().splitlines()[-1]
    out = text_fallback.text_only(response_text="Picked the best ones.", platform="local", session_id="p1")
    assert out == f"Picked the best ones.\n\n{tag}"


def test_two_tags_on_neighbouring_lines_each_get_their_own_paragraph():
    # Markdown joins neighbouring lines into one paragraph, and a tag inside a paragraph shows as text: GLM-5.3 Flash
    # wrote two boards' tags one under the other, and neither board was drawn.
    first, second = draw("t1"), draw("t1")
    reply = f"Drawn:\n{first}\n{second}\nThat's all."
    out = text_fallback.text_only(response_text=reply, platform="local", session_id="t1")
    assert out == f"Drawn:\n\n{first}\n\n{second}\n\nThat's all."


def test_tags_already_in_their_own_paragraphs_and_code_blocks_are_left_alone():
    tag = draw("t2")
    assert text_fallback.text_only(response_text=f"Plan:\n\n{tag}\n\nEnjoy.", platform="local", session_id="t2") is None
    fenced = '```\nPlan:\n::blocks{id="aaaa1111"}\n```'
    assert text_fallback._own_paragraphs(fenced) == fenced


def test_a_ready_made_tag_in_the_reply_does_not_hide_a_forgotten_board_of_the_models_own(monkeypatch):
    # show_blocks drew board A and find_photos drew board B; the reply pasted only B. A is still put back, as it was
    # before ready-made boards joined the safety net.
    photos = importlib.import_module("hermes_genui.tools.photos")
    found = [{"url": "https://img.example.com/kyoto.jpg", "caption": "Kiyomizu-dera", "source": "img.example.com"}]
    monkeypatch.setattr(photos, "find", lambda query, **kw: found)
    own = draw("r1")
    ready = photos.find_photos({"query": "Kyoto"}, session_id="r1").strip().splitlines()[-1]
    out = text_fallback.text_only(response_text=f"Photos:\n\n{ready}", platform="local", session_id="r1")
    assert out == f"Photos:\n\n{ready}\n\n{own}"


def test_a_tag_after_nested_code_fences_still_gets_its_own_paragraph():
    # A four-backtick block holding a three-backtick one: the inner fence must not end the outer block, or the
    # visible tag after it would be read as code and stay glued to its sentence.
    reply = '````markdown\n```\nExample:\n::blocks{id="aaaa1111"}\n````\nPlan:\n::blocks{id="bbbb2222"}'
    assert text_fallback._own_paragraphs(reply) == (
        '````markdown\n```\nExample:\n::blocks{id="aaaa1111"}\n````\nPlan:\n\n::blocks{id="bbbb2222"}')
    tilde = '~~~\n::blocks{id="aaaa1111"}\n~~~'
    assert text_fallback._own_paragraphs(tilde) == tilde
