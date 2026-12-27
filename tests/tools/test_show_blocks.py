import importlib
import json

import pytest

from conftest import load_plugin_package

load_plugin_package()
tools = importlib.import_module("hermes_genui.tools.show_blocks")
plugin_store = importlib.import_module("hermes_genui.core.store")
advanced = importlib.import_module("hermes_genui.core.advanced")

TIMELINE = {"type": "timeline", "groups": [{"label": "Day 1", "items": [{"time": "09:00", "title": "Belém Tower"}]}]}
WIDGET = {"type": "widget", "version": 1, "id": "demo", "title": "Demo", "data": {}, "state": {}, "computed": {},
          "view": [{"kind": "text", "id": "heading", "text": "Demo"}]}
BROKEN_WIDGET = {**WIDGET, "view": [{"kind": "text", "text": "Demo"}]}


@pytest.fixture
def store_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(plugin_store, "default_root", lambda: tmp_path)
    return tmp_path


def stored_id(result: str) -> str:
    last = result.strip().splitlines()[-1]
    assert last.startswith('::blocks{id="') and last.endswith('"}')
    return last[len('::blocks{id="'):-2]


def test_tag_for():
    assert tools.tag_for("7f3a09bc") == '::blocks{id="7f3a09bc"}'


def test_valid_list_is_stored_and_tagged(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE]})
    assert result.startswith(
        "Drawn. Now write your reply, with this line on its own, exactly as it is (don't draw it again):\n")
    assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]


def test_string_json_is_accepted(store_dir):
    result = tools.show_blocks({"blocks": json.dumps([TIMELINE])})
    assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]


def test_lone_object_is_a_list_of_one(store_dir):
    result = tools.show_blocks({"blocks": TIMELINE})
    assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]


def test_problems_are_returned_and_nothing_stored(store_dir):
    result = tools.show_blocks({"blocks": [{"type": "sundial"}]})
    assert result == 'Not drawn. Fix these and call show_blocks again:\n- 0: unknown type "sundial"'
    assert list(store_dir.glob("*.json")) == []


def test_unparseable_string(store_dir):
    result = tools.show_blocks({"blocks": "[{not json"})
    assert result == "Not drawn. Fix these and call show_blocks again:\n- blocks: not valid JSON"
    assert list(store_dir.glob("*.json")) == []


def test_empty_list_is_a_problem(store_dir):
    result = tools.show_blocks({"blocks": []})
    assert result == "Not drawn. Fix these and call show_blocks again:\n- blocks: give at least one block"


def test_schema_description_carries_the_catalog():
    description = tools.SHOW_BLOCKS_SCHEMA["description"]
    assert "timeline" in description and "Paste the returned tag on its own line exactly as returned." in description


PHOTO = {"type": "images", "title": "Lisbon", "images": [{"url": "https://a.example/alfama.jpg", "caption": "Alfama"}]}


def test_photos_must_come_from_find_photos(store_dir):
    result = tools.show_blocks({"blocks": [PHOTO]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      "- 0.images.0: use only image URLs that find_photos or image_generate returned")
    assert list(store_dir.glob("*.json")) == []


def test_photos_found_earlier_are_allowed(store_dir):
    plugin_store.remember_photo_urls(["https://a.example/alfama.jpg"])
    result = tools.show_blocks({"blocks": [{"type": "section", "title": "Day 1", "children": [PHOTO]}]})
    assert result.strip().splitlines()[-1].startswith('::blocks{id="')


def test_include_is_replaced_by_the_stored_board(store_dir):
    board = [{"type": "heading", "text": "NIFTY"}, {"type": "source", "text": "Yahoo"}]
    board_id = plugin_store.save(board, root=store_dir)
    layout = [{"type": "callout", "tone": "tip", "text": "Up on banks."},
              {"type": "section", "title": "Prices", "children": [{"type": "include", "id": board_id}]}]
    result = tools.show_blocks({"blocks": layout})
    stored = plugin_store.load(stored_id(result), root=store_dir)
    assert stored == [layout[0], {"type": "section", "title": "Prices", "children": board}]


def test_unknown_include_is_a_problem(store_dir):
    result = tools.show_blocks({"blocks": [{"type": "include", "id": "0badc0de"}]})
    assert result == "Not drawn. Fix these and call show_blocks again:\n- 0: no stored board with id 0badc0de"


ATOM = {"type": "image", "url": "https://a.example/lake.jpg", "caption": "Ooty lake"}


def test_image_atom_must_come_from_find_photos(store_dir):
    result = tools.show_blocks({"blocks": [{"type": "grid", "children": [ATOM, {"type": "badge", "text": "New"}]}]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      "- 0.children.0.url: use only image URLs that find_photos or image_generate returned")
    plugin_store.remember_photo_urls(["https://a.example/lake.jpg"])
    assert tools.show_blocks({"blocks": [ATOM]}).strip().splitlines()[-1].startswith('::blocks{id="')


def test_flip_and_list_photos_must_come_from_find_photos(store_dir):
    flip = {"type": "flip", "cards": [{"front": "Q", "back": "A"},
                                      {"front": "Where?", "back": "Ooty", "image": "https://a.example/ooty.jpg"}]}
    listed = {"type": "list", "items": [{"title": "Third Wave"}, {"title": "Dyu"},
                                        {"title": "Matamaal", "image": "https://a.example/m.jpg"}]}
    result = tools.show_blocks({"blocks": [flip, listed]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      "- 0.cards.1.image: use only image URLs that find_photos or image_generate returned\n"
                      "- 1.items.2.image: use only image URLs that find_photos or image_generate returned")


def test_tile_photos_must_come_from_find_photos(store_dir):
    tiles = {"type": "tiles", "items": [{"title": "Kyoto", "ask": "Plan Kyoto"}, {"title": "Nara", "ask": "Plan Nara"},
                                        {"title": "Osaka", "ask": "Plan Osaka", "image": "https://a.example/o.jpg"}]}
    result = tools.show_blocks({"blocks": [tiles]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      "- 0.items.2.image: use only image URLs that find_photos or image_generate returned")
    plugin_store.remember_photo_urls(["https://a.example/o.jpg"])
    assert tools.show_blocks({"blocks": [tiles]}).strip().splitlines()[-1].startswith('::blocks{id="')


def two_tabs(first: list, second: list) -> dict:
    return {"type": "tabs", "tabs": [{"label": "One", "children": first}, {"label": "Two", "children": second}]}


def test_include_inside_a_tab_is_resolved(store_dir):
    board = [{"type": "heading", "text": "NIFTY"}, {"type": "source", "text": "Yahoo"}]
    board_id = plugin_store.save(board, root=store_dir)
    note = {"type": "text", "text": "x"}
    result = tools.show_blocks({"blocks": [two_tabs([note], [{"type": "include", "id": board_id}])]})
    assert plugin_store.load(stored_id(result), root=store_dir) == [two_tabs([note], board)]


def test_unknown_include_inside_a_tab_is_a_problem(store_dir):
    result = tools.show_blocks({"blocks": [two_tabs([{"type": "include", "id": "0badc0de"}], [TIMELINE])]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      "- 0.tabs.0.children.0: no stored board with id 0badc0de")


def test_unknown_photo_inside_a_tab_is_refused(store_dir):
    section = {"type": "section", "title": "S", "children": [ATOM]}
    result = tools.show_blocks({"blocks": [two_tabs([TIMELINE], [section])]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      "- 0.tabs.1.children.0.children.0.url: use only image URLs that find_photos or "
                      "image_generate returned")
    plugin_store.remember_photo_urls(["https://a.example/lake.jpg"])
    assert tools.show_blocks({"blocks": [two_tabs([TIMELINE], [ATOM])]}).strip().splitlines()[-1].startswith("::blocks")


# --- a board can't grow without bound through include -----------------------------------------------------------------


def nested_rows(depth: int, inner: dict) -> dict:
    block = inner
    for _ in range(depth):
        block = {"type": "row", "children": [block]}
    return block


def test_includes_cant_grow_a_board_without_bound(store_dir):
    board_id = plugin_store.save([{"type": "text", "text": "x" * 1000}], root=store_dir)
    results = []
    for _ in range(3):
        result = tools.show_blocks({"blocks": [{"type": "include", "id": board_id}] * 40})
        results.append(result)
        if result.startswith("Not drawn"):
            break
        board_id = stored_id(result)
    assert results[-1].startswith("Not drawn: board too big (")
    assert results[-1].endswith(" KB, max 256 KB). Draw less or split it.")
    assert sum(f.stat().st_size for f in store_dir.glob("*.json")) < 256 * 1024


def test_100_includes_are_too_many_blocks(store_dir):
    board_id = plugin_store.save([{"type": "text", "text": "hi"}], root=store_dir)
    result = tools.show_blocks({"blocks": [{"type": "include", "id": board_id}] * 100})
    assert result == "Not drawn. Fix these and call show_blocks again:\n- blocks: too many blocks (max 40)"


def test_a_board_over_64kb_cant_be_included(store_dir):
    big_id = plugin_store.save([{"type": "text", "text": "x" * (70 * 1024)}], root=store_dir)
    result = tools.show_blocks({"blocks": [{"type": "include", "id": big_id}]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      f"- 0: board {big_id} is too big to include (max 64 KB)")


def test_an_include_cant_nest_a_board_too_deep(store_dir):
    deep_id = plugin_store.save([nested_rows(7, {"type": "text", "text": "hi"})], root=store_dir)
    result = tools.show_blocks({"blocks": [nested_rows(7, {"type": "include", "id": deep_id})]})
    assert result.startswith("Not drawn. Fix these and call show_blocks again:\n- 0.children.0")
    assert result.endswith(": nested too deep (max 8)")


def test_includes_cant_take_a_board_past_its_details_cap(store_dir):
    twelve = [{"type": "list", "items": [{"title": f"Item {i}", "info": [{"type": "text", "text": "x"}]}
                                         for i in range(12)]}]
    board_id = plugin_store.save(twelve, root=store_dir)
    include = {"type": "include", "id": board_id}
    assert tools.show_blocks({"blocks": [include] * 2}).strip().splitlines()[-1].startswith("::blocks")  # 24
    assert tools.show_blocks({"blocks": [include] * 3}) == (
        "Not drawn. Fix these and call show_blocks again:\n- blocks: too many details (max 24 per board)")


def test_resolve_includes_is_depth_guarded(store_dir):
    problems: list[str] = []
    tools.resolve_includes([nested_rows(600, {"type": "text", "text": "hi"})], problems)
    assert len(problems) == 1 and problems[0].endswith(": nested too deep (max 8)")


def test_step_photos_must_come_from_find_photos(store_dir):
    steps = {"type": "steps", "items": [{"title": "A"}, {"title": "B", "image": "https://a.example/s.jpg"}]}
    out = tools.show_blocks({"blocks": [steps]})
    assert out == ("Not drawn. Fix these and call show_blocks again:\n"
                   "- 0.items.1.image: use only image URLs that find_photos or image_generate returned")
    plugin_store.remember_photo_urls(["https://a.example/s.jpg"])
    assert "::blocks{" in tools.show_blocks({"blocks": [steps]})


def _spec(kind: str) -> str:
    return importlib.import_module("hermes_genui.core.catalog_text").spec(kind)


def test_a_refused_block_comes_back_with_how_to_write_it(store_dir):
    chart = {"type": "chart", "kind": "line", "x": ["Jan", "Feb"], "series": [{"name": "Bill", "data": [2100]}]}
    result = tools.show_blocks({"blocks": [chart]})
    problems, _, guide = result.partition("\n\nHow to write it:\n")
    assert problems.startswith("Not drawn. Fix these and call show_blocks again:\n- 0.series.0")
    assert guide == _spec("chart")
    assert guide.startswith('chart: write {"type": "chart", ...}.') and '\nExample: {"type":"chart"' in guide
    assert list(store_dir.glob("*.json")) == []


def test_a_block_without_a_type_comes_back_with_the_guessed_blocks_guide(store_dir):
    timeline = {"groups": [{"label": "Day 1", "items": [{"time": "09:00", "title": "Amber Fort"}]}]}
    result = tools.show_blocks({"blocks": [timeline]})
    assert result.endswith("\n\nHow to write it:\n" + _spec("timeline"))


def test_the_guide_covers_each_refused_kind_once(store_dir):
    bad_chart = {"type": "chart", "kind": "line", "x": ["a"], "series": [{"name": "s", "data": []}]}
    bad_table = {"type": "table", "columns": ["A"]}
    inside = {"type": "row", "children": [bad_table, dict(bad_chart)]}
    result = tools.show_blocks({"blocks": [bad_chart, inside]})
    guide = result.partition("\n\nHow to write them:\n")[2]
    assert guide == _spec("chart") + "\n" + _spec("table")


def test_an_unknown_type_has_no_guide_to_attach(store_dir):
    assert tools.show_blocks({"blocks": [{"type": "sundial"}]}) == (
        'Not drawn. Fix these and call show_blocks again:\n- 0: unknown type "sundial"')


def test_the_guide_stops_at_three_kinds(store_dir):
    bad = [{"type": "chart", "kind": "line", "x": ["a"], "series": [{"name": "s", "data": []}]},
           {"type": "table", "columns": ["A"]},
           {"type": "timeline", "groups": []},
           {"type": "kpis", "items": []}]
    guide = tools.show_blocks({"blocks": bad}).partition("\n\nHow to write them:\n")[2]
    assert guide == "\n".join(_spec(k) for k in ("chart", "table", "timeline"))


def test_a_made_up_icon_comes_back_with_the_icons_to_choose_from(store_dir):
    flow = {"type": "flow", "id": "upi", "nodes": [{"id": "app", "label": "App", "icon": "phone"},
                                                   {"id": "bank", "label": "Bank", "icon": "bank"}]}
    result = tools.show_blocks({"blocks": [flow]})
    assert "isn't one of the catalog icons" in result
    assert result.endswith(importlib.import_module("hermes_genui.core.catalog_text").icons_line())


# --- the placement words --------------------------------------------------------------------------------------------


def test_a_board_align_comes_back_as_an_envelope(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "align": " Center "})
    board = plugin_store.load(stored_id(result), root=store_dir)
    assert board == {"align": "center", "blocks": [TIMELINE]}


def test_a_board_text_align_rides_the_same_envelope(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "text_align": "right"})
    board = plugin_store.load(stored_id(result), root=store_dir)
    assert board == {"text_align": "right", "blocks": [TIMELINE]}


def test_both_words_share_the_one_envelope(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "align": "center", "text_align": "center"})
    board = plugin_store.load(stored_id(result), root=store_dir)
    assert board == {"align": "center", "text_align": "center", "blocks": [TIMELINE]}


def test_no_word_or_a_junk_word_stores_the_plain_list(store_dir):
    for params in ({"blocks": [TIMELINE]}, {"blocks": [TIMELINE], "align": "middle"},
                   {"blocks": [TIMELINE], "text_align": 7}):
        result = tools.show_blocks(dict(params))
        assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]


def test_centering_one_block_leaves_the_board_default_left(store_dir):
    # Sagar's note: "center the verdict" centered the WHOLE board because the model reached for the call's
    # words. The ask for ONE block belongs to that block, and the tool must never turn a block's align into
    # a board word: the board stays a plain list (board default left) and the word rides inside the block.
    text = {"type": "text", "text": "A verdict worth centering"}
    blocks = [{"type": "heading", "text": "Picks"}, {**text, "align": "center"}]
    result = tools.show_blocks({"blocks": blocks})
    board = plugin_store.load(stored_id(result), root=store_dir)
    assert board == blocks  # stored plain, the ask living inside the block's own JSON
    assert plugin_store.align_of(board) is None
    assert plugin_store.text_align_of(board) is None


def test_the_menu_points_a_single_block_ask_at_the_block():
    # The guidance fix for the same note: the menu must say, in the model's own words, that one block's ask
    # is that block's word, and that the call's board words move the whole board.
    menu = importlib.import_module("hermes_genui.core.catalog_text").menu()
    assert "say it on that block" in menu
    assert "move the whole board" in menu


def test_the_board_words_say_they_move_the_whole_board():
    props = tools.SHOW_BLOCKS_SCHEMA["parameters"]["properties"]
    assert "moves the whole board" in props["align"]["description"]
    assert "moves the whole board" in props["text_align"]["description"]
    # and the two asks stay distinct: the text word reads words, it never sits the cards.
    assert "never where cards sit" in props["text_align"]["description"]


def test_an_included_envelope_board_lends_only_its_blocks(store_dir):
    board_id = plugin_store.save({"align": "center", "blocks": [TIMELINE]}, root=store_dir)
    layout = [{"type": "row", "children": [{"type": "include", "id": board_id}]}]
    result = tools.show_blocks({"blocks": layout})
    stored = plugin_store.load(stored_id(result), root=store_dir)
    assert stored == [{"type": "row", "children": [TIMELINE]}]  # the kept board's own words stay on its board


def test_the_envelope_words_count_in_the_boards_size(store_dir, monkeypatch):
    import json as _json
    monkeypatch.setattr(plugin_store, "BOARD_LIMIT", len(_json.dumps([TIMELINE])) + 20)
    plain = tools.show_blocks({"blocks": [TIMELINE]})
    assert plain.startswith("Drawn.")
    big = tools.show_blocks({"blocks": [TIMELINE], "align": "center", "text_align": "center"})
    assert big.startswith("Not drawn: board too big (")
# --- follow-ups: the board's tappable continuations ride the same envelope (enhancement #5) ----------------------

def test_follow_ups_are_stored_beside_the_blocks(store_dir):
    ups = [{"label": "Plan day 2", "run": "Plan the second day of my Kyoto itinerary"},
           {"label": "Find trains", "run": "Compare trains between Kyoto and Osaka"}]
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": ups})
    assert plugin_store.load(stored_id(result), root=store_dir) == {"follow_ups": ups, "blocks": [TIMELINE]}


def test_a_board_that_says_no_follow_ups_stores_what_it_always_stored(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE]})
    assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]


def test_follow_up_text_is_trimmed(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE],
                                "follow_ups": [{"label": "  Plan day 2 ", "run": "  Plan it  "}]})
    assert plugin_store.load(stored_id(result), root=store_dir) == {
        "follow_ups": [{"label": "Plan day 2", "run": "Plan it"}], "blocks": [TIMELINE]}


def test_control_characters_never_reach_a_follow_up(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE],
                                "follow_ups": [{"label": "Plan\x1b day", "run": "Plan\x07 day 2"}]})
    assert plugin_store.load(stored_id(result), root=store_dir)["follow_ups"] == [
        {"label": "Plan day", "run": "Plan day 2"}]


def test_a_long_follow_up_message_is_kept_whole(store_dir):
    run = "Expand every line of this board into a careful plan" + " for the rest of the trip" * 10
    assert len(run) > 120  # the host's own length convention then drafts it whole; nothing is ever cut
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": [{"label": "Go deeper", "run": run}]})
    assert plugin_store.load(stored_id(result), root=store_dir)["follow_ups"][0]["run"] == run


def test_a_follow_up_may_carry_a_new_line(store_dir):
    run = "Plan day 2\nwith early starts"
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": [{"label": "Both days", "run": run}]})
    assert plugin_store.load(stored_id(result), root=store_dir)["follow_ups"][0]["run"] == run


def test_a_follow_up_that_sends_a_command_is_refused(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": [{"label": "Reset", "run": "/reset"}]})
    assert result.startswith("Not drawn.")
    assert "follow_ups.0" in result and "can't start with / @ or !" in result
    assert list(store_dir.glob("*.json")) == []


@pytest.mark.parametrize("hidden", ["\u200b", "\u200d", "\u2060", "\ufeff", "\u202e", "\u200b \u200c"])
def test_a_command_behind_an_invisible_mark_is_still_refused(store_dir, hidden):
    # Cleaning drops these marks before the message is stored or sent, so "\u200b/reset" would become "/reset".
    for blocks, follow_ups in (([TIMELINE], [{"label": "Reset", "run": hidden + "/reset"}]),
                               ([{"type": "tiles", "items": [{"title": "Go", "ask": hidden + "!ls"},
                                                         {"title": "Stay", "ask": "Stay put"}]}], None)):
        call = {"blocks": blocks} | ({"follow_ups": follow_ups} if follow_ups else {})
        result = tools.show_blocks(call)
        assert result.startswith("Not drawn."), (repr(hidden), result)
        assert "can't start with / @ or !" in result
    assert list(store_dir.glob("*.json")) == []


def test_an_ordinary_message_with_a_joiner_still_draws(store_dir):
    run = "Plan a trip for the \U0001F468\u200d\U0001F469\u200d\U0001F467 family"   # an emoji family keeps its joiners
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": [{"label": "Family", "run": run}]})
    assert not result.startswith("Not drawn."), result


def test_a_follow_up_that_pulls_a_file_is_refused(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE],
                                "follow_ups": [{"label": "Notes", "run": "Summarise @file:notes.md"}]})
    assert result.startswith("Not drawn.")
    assert "follow_ups.0" in result and "@-references" in result
    assert list(store_dir.glob("*.json")) == []


def test_a_follow_up_needs_a_label_and_a_message(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": [{"label": "Only a label"}]})
    assert "follow_ups.0: button needs a label and a run message" in result


def test_too_many_follow_ups_is_a_problem(store_dir):
    five = [{"label": f"Go {i}", "run": f"Continue number {i}"} for i in range(5)]
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": five})
    assert "follow_ups: needs 1-4 buttons" in result


def test_an_empty_follow_ups_list_is_a_problem(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": []})
    assert "follow_ups: needs 1-4 buttons" in result


def test_follow_ups_must_be_a_list(store_dir):
    result = tools.show_blocks({"blocks": [TIMELINE], "follow_ups": "just keep going"})
    assert "follow_ups: needs a list of buttons" in result


def test_follow_ups_ride_with_the_other_board_words(store_dir):
    other = plugin_store.save([TIMELINE], root=store_dir)
    ups = [{"label": "Go", "run": "Tell me more"}]
    result = tools.show_blocks({"blocks": [TIMELINE], "links": [other], "follow_ups": ups})
    assert plugin_store.load(stored_id(result), root=store_dir) == {
        "links": [{"id": other}], "follow_ups": ups, "blocks": [TIMELINE]}


def test_follow_ups_survive_an_update_in_place(store_dir):
    first = tools.show_blocks({"blocks": [TIMELINE]})
    addr = stored_id(first)
    ups = [{"label": "Go deeper", "run": "Tell me more about day 2"}]
    result = tools.show_blocks({"blocks": [TIMELINE], "target": addr, "follow_ups": ups})
    assert stored_id(result) == addr  # the same address, in place
    board = plugin_store.load(addr, root=store_dir)  # update stamps version/updated_at itself
    assert board["follow_ups"] == ups and board["blocks"] == [TIMELINE]


def test_follow_ups_are_documented_where_the_model_reads_the_params(store_dir):
    desc = tools.SHOW_BLOCKS_SCHEMA["parameters"]["properties"]["follow_ups"]["description"]
    assert "label" in desc and "run" in desc and "tap" in desc


def test_including_a_board_takes_its_blocks_and_not_its_follow_ups(store_dir):
    ups = [{"label": "Go", "run": "Tell me more"}]
    board_id = plugin_store.save({"follow_ups": ups, "blocks": [TIMELINE]}, root=store_dir)
    result = tools.show_blocks({"blocks": [{"type": "include", "id": board_id}]})
    assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]


def test_every_object_list_in_the_schema_stays_open_for_grammar_constrained_servers():
    # Hermes adds an empty "properties" to every object for llama.cpp; without an open door the grammar allows only
    # {}, and every board arrives as [{}] (#86). Each item list must say its objects take their own fields.
    props = tools.SHOW_BLOCKS_SCHEMA["parameters"]["properties"]
    lists = {name: p["items"] for name, p in props.items() if p.get("type") == "array"}
    assert set(lists) == {"blocks", "links", "follow_ups"}
    for name, items in lists.items():
        assert items == {"type": "object", "additionalProperties": True}, name
    assert lists["blocks"] is not lists["links"]  # one copy each: a caller changing one list cannot change the others
# --- the Advanced rendering gate (#64) ----------------------------------------------------------------------------


@pytest.fixture
def gate(tmp_path, monkeypatch):
    """The setting and a gate root of its own, so a board write and a gate write are easy to tell apart."""
    settings = {"advanced_rendering": "off"}
    monkeypatch.setattr(advanced, "_CONFIG", [lambda key, default=None: settings.get(key, default)])
    monkeypatch.setattr(advanced, "default_root", lambda: tmp_path / "gate")
    return settings


def test_off_refuses_a_widget_and_stores_nothing(store_dir, gate):
    result = tools.show_blocks({"blocks": [WIDGET]})
    assert result == advanced.OFF_REFUSAL
    assert list(store_dir.glob("*.json")) == []
    assert not (store_dir / "gate" / advanced.GATE_FILE).exists()


def test_a_missing_or_invalid_setting_means_off(store_dir, gate):
    for value in (None, "auto", "sometimes"):
        gate["advanced_rendering"] = value
        assert tools.show_blocks({"blocks": [WIDGET]}, model="small-local") == advanced.OFF_REFUSAL
    assert list(store_dir.glob("*.json")) == []
    assert advanced.status("small-local") is None


def test_off_takes_effect_on_the_next_call_after_switching_from_on(store_dir, gate):
    gate["advanced_rendering"] = "on"
    first = tools.show_blocks({"blocks": [WIDGET]}, model="small-local")
    assert plugin_store.load(stored_id(first), root=store_dir) == [WIDGET]
    gate["advanced_rendering"] = "off"
    assert tools.show_blocks({"blocks": [WIDGET]}, model="small-local") == advanced.OFF_REFUSAL
    assert len(list(store_dir.glob("*.json"))) == 1  # no second board was stored


def test_on_refuses_a_malformed_widget_and_records_a_failed_gate(store_dir, gate):
    gate["advanced_rendering"] = "on"
    result = tools.show_blocks({"blocks": [BROKEN_WIDGET]}, model="small-local")
    assert result.startswith("Not drawn.")
    assert '0.view.0: element needs an id like "heading"' in result
    assert result.endswith(advanced.GATE_FALLBACK_PLAIN)
    assert advanced.status("small-local") == "failed"
    assert list(store_dir.glob("*.json")) == []


def test_on_draws_a_valid_widget_and_records_a_pass(store_dir, gate):
    gate["advanced_rendering"] = "on"
    result = tools.show_blocks({"blocks": [WIDGET]}, model="small-local")
    assert result.strip().splitlines()[-1].startswith('::blocks{id="')
    assert advanced.status("small-local") == "passed"
    assert plugin_store.load(stored_id(result), root=store_dir) == [WIDGET]


def test_on_refuses_the_next_widget_from_a_model_that_failed(store_dir, gate):
    gate["advanced_rendering"] = "on"
    advanced.record("small-local", False)
    result = tools.show_blocks({"blocks": [WIDGET]}, model="small-local")
    assert result == advanced.GATE_FALLBACK_PLAIN
    assert list(store_dir.glob("*.json")) == []


def test_a_non_widget_board_is_unchanged_and_leaves_the_gate_alone(store_dir, gate):
    gate["advanced_rendering"] = "on"
    result = tools.show_blocks({"blocks": [TIMELINE]}, model="small-local")
    assert plugin_store.load(stored_id(result), root=store_dir) == [TIMELINE]
    assert advanced.status("small-local") is None
    assert not (store_dir / "gate" / advanced.GATE_FILE).exists()


def test_an_explicit_passed_check_lets_the_first_widget_draw(store_dir, gate):
    gate["advanced_rendering"] = "on"
    check = importlib.import_module("hermes_genui.tools.check_render_capability")
    assert check.check_render_capability({"blocks": [WIDGET]}, model="small-local") == check.PASS_TEXT
    result = tools.show_blocks({"blocks": [WIDGET]}, model="small-local")
    assert result.strip().splitlines()[-1].startswith('::blocks{id="')
    gate_file = store_dir / "gate" / advanced.GATE_FILE
    record = json.loads(gate_file.read_text(encoding="utf-8"))
    assert record["models"]["small-local"] == {"status": "passed", "checks": 1}


WHY_PHOTO = "use only image URLs that find_photos or image_generate returned"


def test_person_photo_must_come_from_find_photos(store_dir):
    person = {"type": "person", "name": "Ada", "image": "https://made.up/ada.jpg"}
    result = tools.show_blocks({"blocks": [person]})
    assert result == f"Not drawn. Fix these and call show_blocks again:\n- 0.image: {WHY_PHOTO}"
    plugin_store.remember_photo_urls(["https://made.up/ada.jpg"])
    assert tools.show_blocks({"blocks": [person]}).strip().splitlines()[-1].startswith('::blocks{id="')


def test_photos_in_a_person_without_a_photo_is_empty():
    assert tools.photos_in({"type": "person", "name": "Ada"}) == []


def test_unknown_photo_inside_item_details_is_refused(store_dir):
    images = {"type": "images", "images": [{"url": "https://made.up/b.jpg"}]}
    timeline = {"type": "timeline", "groups": [{"label": "Day 1", "items": [
        {"time": "09:00", "title": "Tower"}, {"time": "11:00", "title": "Alfama", "info": [images]}]}]}
    result = tools.show_blocks({"blocks": [timeline]})
    assert result == ("Not drawn. Fix these and call show_blocks again:\n"
                      f"- 0.groups.0.items.1.info.0.images.0: {WHY_PHOTO}")
    plugin_store.remember_photo_urls(["https://made.up/b.jpg"])
    assert tools.show_blocks({"blocks": [timeline]}).strip().splitlines()[-1].startswith('::blocks{id="')


def test_person_photo_inside_details_is_refused(store_dir):
    person = {"type": "person", "name": "Ada", "image": "https://made.up/ada.jpg"}
    callout = {"type": "callout", "tone": "tip", "text": "Ask her.", "info": [person]}
    assert tools.unknown_photos([callout], set()) == [f"0.info.0.image: {WHY_PHOTO}"]
    assert tools.unknown_photos([callout], {"https://made.up/ada.jpg"}) == []


def test_unknown_photo_inside_a_chart_point_info_is_refused(store_dir):
    chart = {"type": "chart", "kind": "bar", "x": ["Q1", "Q2"], "series": [{"name": "Sales", "y": [1, 2]}],
             "point_info": {"Q1": [{"type": "image", "url": "https://made.up/q1.jpg"}]}}
    assert tools.unknown_photos([chart], set()) == [f"0.point_info.Q1.0.url: {WHY_PHOTO}"]
    assert tools.unknown_photos([chart], {"https://made.up/q1.jpg"}) == []


def test_unknown_photo_inside_a_section_inside_details_is_refused(store_dir):
    section = {"type": "section", "title": "More", "children": [{"type": "image", "url": "https://made.up/s.jpg"}]}
    callout = {"type": "callout", "tone": "tip", "text": "Ask her.", "info": [section]}
    assert tools.unknown_photos([callout], set()) == [f"0.info.0.children.0.url: {WHY_PHOTO}"]
    assert tools.unknown_photos([callout], {"https://made.up/s.jpg"}) == []


def test_person_photo_written_as_photo_is_checked():
    person = {"type": "person", "name": "Ada", "photo": "https://made.up/ada.jpg"}
    callout = {"type": "callout", "tone": "tip", "text": "Ask her.", "info": [person]}
    assert tools.unknown_photos([person], set()) == [f"0.photo: {WHY_PHOTO}"]
    assert tools.unknown_photos([callout], set()) == [f"0.info.0.photo: {WHY_PHOTO}"]
    assert tools.unknown_photos([person, callout], {"https://made.up/ada.jpg"}) == []


def test_person_image_wins_over_photo():
    both = {"type": "person", "name": "Ada", "image": "https://a.example/i.jpg", "photo": "https://made.up/p.jpg"}
    assert tools.photos_in(both) == [("image", "https://a.example/i.jpg")]


def test_a_notes_cover_picture_must_come_from_find_photos(store_dir):
    sections = [{"title": "One", "text": "Some prose."}, {"title": "Two", "text": "Some more."}]
    note = {"type": "notes", "title": "T", "sections": sections, "cover": {"type": "image", "url": "https://made.up/c.jpg"}}
    assert tools.show_blocks({"blocks": [note]}).endswith(f"- 0.cover.url: {WHY_PHOTO}")
    assert tools.unknown_photos([note], {"https://made.up/c.jpg"}) == []
    drawn = {"type": "drawing", "svg": "<svg/>", "info": [{"type": "image", "url": "https://made.up/i.jpg"}]}
    assert tools.unknown_photos([{**note, "cover": drawn}], set()) == [f"0.cover.info.0.url: {WHY_PHOTO}"]
