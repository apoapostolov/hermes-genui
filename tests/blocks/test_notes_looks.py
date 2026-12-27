"""The looks of a note (blocks/notes.py): their names, what a new note starts in, and what block_guide says of one."""

import importlib

import pytest

from conftest import load_plugin_package

load_plugin_package()
notes = importlib.import_module("hermes_genui.blocks.notes")
store = importlib.import_module("hermes_genui.core.store")
show = importlib.import_module("hermes_genui.tools.show_blocks")
guide = importlib.import_module("hermes_genui.tools.block_guide")

NOTE = {"type": "notes", "title": "T", "sections": [{"title": "A", "text": "One."}, {"title": "B", "text": "Two."}]}


@pytest.fixture
def folder(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "default_root", lambda: tmp_path)
    return tmp_path


def drawn(block: dict) -> tuple[str, dict]:
    """The id and the stored block of a board of one."""
    result = show.show_blocks({"blocks": [block]})
    board_id = result.strip().splitlines()[-1].split('"')[1]
    return board_id, store.load(board_id)[0]


def test_a_look_has_a_name_and_other_words_for_it():
    assert [notes.look_of(word) for word in ("newspaper", " Cloth book ", "cloth_green", "News")] == [
        "newspaper", "cloth", "cloth-green", "newspaper"]
    assert [notes.look_of(word) for word in ("sepia", "", 7, None, ["cloth"])] == [None] * 5


def test_every_note_on_a_board_gets_a_look_and_the_blocks_given_are_left_alone():
    board = [{"type": "tabs", "tabs": [{"label": "One", "children": [NOTE]}]}, {**NOTE, "look": "Magazine"},
             {**NOTE, "look": "sepia"}, {"type": "text", "text": "x"}]
    dressed = notes.with_looks(board, "cloth")
    assert dressed[0]["tabs"][0]["children"][0]["look"] == "cloth"
    assert [block.get("look") for block in dressed[1:]] == ["magazine", "cloth", None]
    assert "look" not in NOTE and board[2]["look"] == "sepia"


def test_a_new_note_starts_as_a_newspaper_then_in_the_last_look_picked(folder):
    first, block = drawn(NOTE)
    assert block["look"] == "newspaper"
    store.save_state(first, {"k:9f.look": "cloth-blue"})
    assert drawn(NOTE)[1]["look"] == "cloth-blue"
    # A look the user asked for wins; a tick saved beside an old look is no new pick.
    assert drawn({**NOTE, "look": "magazine"})[1]["look"] == "magazine"
    second, _ = drawn(NOTE)
    store.save_state(second, {"k:1a.look": "plain"})
    store.save_state(first, {"k:9f.look": "cloth-blue", "0": [1]})
    assert drawn(NOTE)[1]["look"] == "plain"


def test_a_look_nobody_knows_is_never_remembered(folder):
    board_id, _ = drawn(NOTE)
    store.save_state(board_id, {"k:9f.look": {"a": 1}, "k:8e.look": "../x"})
    assert store.last_note_look() is None
    store.save_state(board_id, {"k:9f.look": "sepia"})
    assert drawn(NOTE)[1]["look"] == "newspaper"


def test_a_look_asked_for_as_a_block_brings_the_note():
    text = guide.block_guide({"blocks": ["newspaper"]})
    assert text.startswith('newspaper is a look of notes: write {"type": "notes", "look": "newspaper", ...}.')
    assert "notes: write" in text and "No block named" not in text
    assert guide.block_guide({"blocks": ["notes", "newspaper"]}).count("Fields: title") == 1
    assert "No block named" in guide.block_guide({"blocks": ["plain"]})
