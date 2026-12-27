"""The ✦ button's routes: GET /prompts (recipes and saved prompts) and PUT /prompts/mine (the whole saved list)."""

import importlib.util
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from conftest import ROOT


@pytest.fixture
def client(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("hb_plugin_api_prompts", ROOT / "dashboard" / "plugin_api.py")
    api = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(api)
    blocks = tmp_path / "plugin-data" / "hermes-genui" / "blocks"
    monkeypatch.setattr(api.store, "default_root", lambda: blocks)
    app = FastAPI()
    app.include_router(api.router)
    http = TestClient(app)
    http.api = api  # for tests that stand in for the Hermes config
    return http, blocks


# The block kinds the list can name and sketch (web/src/prompts/recipes.ts: BLOCK_NAMES).
KINDS = {"upnext", "calendar", "tabs", "table", "line", "bar", "buttons", "kpis", "callout", "tiles", "weather",
         "tasks", "checklist", "flow", "flip", "progress", "calculator", "streak", "heatmap", "sections", "story",
         "motion", "drawing", "notes", "video", "options", "gauge", "funnel", "pareto"}


def _recipes() -> list[dict]:
    return json.loads((ROOT / "core" / "prompts" / "templates.json").read_text(encoding="utf-8"))


def test_recipes_ship_and_nothing_is_saved_at_first(client):
    http, _ = client
    body = http.get("/prompts").json()
    assert body["mine"] == []
    assert body["templates"] == _recipes()
    assert [r["title"] for r in body["templates"]] == [
        "Trip planner", "Stock deep-dive", "Compare & pick", "My week", "Learn a topic", "Loan what-if",
        "Habit tracker", "Research report", "Presentation", "Draw it for me", "Notes like a book",
        "Watch it change", "Learn from a video", "Help me decide", "Numbers check-up",
    ]
    trip = body["templates"][0]
    assert trip["text"].startswith(
        "Draw a genui board for a [3]-day trip to [Mahabaleshwar] this weekend, from [Pune].\n- An Up next strip")
    assert trip["fields"]["Mahabaleshwar"] == "Place"
    assert "A cost calculator with sliders" in trip["text"]


def test_each_recipe_is_whole_and_its_fields_are_its_blanks():
    recipes = _recipes()
    assert len(recipes) == 15
    assert len({r["id"] for r in recipes}) == 15
    for r in recipes:
        assert r["title"].strip() and r["glyph"].strip(), r["id"]
        assert r["blocks"] and set(r["blocks"]) <= KINDS, r["id"]
        assert all(f"[{key}]" in r["text"] for key in r["fields"]), r["id"]
        assert all(isinstance(label, str) and label for label in r["fields"].values()), r["id"]
        assert len(r["text"]) <= 2000, r["id"]


def test_a_recipe_with_money_lets_you_change_the_currency():
    # The trip, the report and the options pick their money themselves, so the currency is a blank of its own. The loan
    # and the comparison carry it inside their amounts ([₹50 lakh], [phones under ₹50,000]), already blanks.
    recipes = {r["id"]: r for r in _recipes()}
    for rid in ("trip", "report", "options"):
        assert recipes[rid]["fields"].get("INR") == "Currency", rid
    assert "[₹50 lakh]" in recipes["loan"]["text"]
    assert "[phones under ₹50,000]" in recipes["cmp"]["text"]


def test_the_list_knows_every_kind_a_recipe_uses():
    names = (ROOT / "web" / "src" / "prompts" / "recipes.ts").read_text(encoding="utf-8")
    assert all(f"  {kind}: \"" in names for kind in KINDS)


def test_recipes_pass_through_and_an_entry_without_text_is_dropped(tmp_path):
    (tmp_path / "store.py").write_text((ROOT / "core" / "prompts" / "store.py").read_text(encoding="utf-8"),
                                       encoding="utf-8")
    trip = {"id": "trip", "title": "Trip", "glyph": "✈", "blocks": ["table"], "fields": {"3": "Days"},
            "text": "[3] days"}
    (tmp_path / "templates.json").write_text(json.dumps([trip, {"id": "x"}, {"text": 3}, "loose"]), encoding="utf-8")
    spec = importlib.util.spec_from_file_location("hb_prompts_store_copy", tmp_path / "store.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.load_templates() == [trip]
    (tmp_path / "templates.json").write_text("{broken", encoding="utf-8")
    assert mod.load_templates() == []


def test_saved_prompts_come_back_trimmed_and_sit_beside_the_blocks(client):
    http, blocks = client
    response = http.put("/prompts/mine", json={"mine": ["  Plan my week ", "Turn [notes] into cards"]})
    assert response.status_code == 200
    assert response.json() == {"mine": ["Plan my week", "Turn [notes] into cards"]}
    assert http.get("/prompts").json()["mine"] == ["Plan my week", "Turn [notes] into cards"]
    saved = blocks.parent / "prompts.json"
    assert json.loads(saved.read_text(encoding="utf-8")) == {"mine": ["Plan my week", "Turn [notes] into cards"]}


def test_last_write_wins_and_an_empty_list_clears(client):
    http, _ = client
    http.put("/prompts/mine", json={"mine": ["a", "b"]})
    http.put("/prompts/mine", json={"mine": ["b"]})
    assert http.get("/prompts").json()["mine"] == ["b"]
    assert http.put("/prompts/mine", json={"mine": []}).status_code == 200
    assert http.get("/prompts").json()["mine"] == []


@pytest.mark.parametrize(("body", "error"), [
    ({"mine": "Plan my week"}, "body must be {\"mine\": [\"prompt\", ...]}"),
    ({"prompts": ["x"]}, "body must be {\"mine\": [\"prompt\", ...]}"),
    (["x"], "body must be {\"mine\": [\"prompt\", ...]}"),
    ({"mine": ["ok", 3]}, "prompt 2 is not text"),
    ({"mine": ["ok", "   "]}, "prompt 2 is empty"),
    ({"mine": ["x" * 2001]}, "prompt 1 is over 2,000 characters"),
    ({"mine": ["x"] * 51}, "at most 50 saved prompts"),
])
def test_a_bad_list_is_refused_with_a_reason_and_nothing_changes(client, body, error):
    http, _ = client
    http.put("/prompts/mine", json={"mine": ["kept"]})
    response = http.put("/prompts/mine", json=body)
    assert response.status_code == 400
    assert response.json() == {"error": error}
    assert http.get("/prompts").json()["mine"] == ["kept"]


def test_not_json_is_refused(client):
    http, _ = client
    response = http.put("/prompts/mine", content=b"not json", headers={"content-type": "application/json"})
    assert response.status_code == 400


def test_the_longest_allowed_list_fits_and_a_huge_body_is_refused_unread(client):
    http, _ = client
    full = ["€" * 2000] * 50
    assert http.put("/prompts/mine", json={"mine": full}).status_code == 200
    assert http.get("/prompts").json()["mine"] == full
    response = http.put("/prompts/mine", content=b"x", headers={"content-length": str(10 * 1024 * 1024)})
    assert response.status_code == 413


def test_the_longest_list_fits_even_when_every_character_is_escaped(client):
    # A client with ensure_ascii writes an emoji as a 12-byte surrogate pair: 50 x 2,000 of them is about 1.2 MB.
    http, _ = client
    full = ["😀" * 2000] * 50
    body = json.dumps({"mine": full}).encode()
    assert len(body) > 1024 * 1024
    response = http.put("/prompts/mine", content=body, headers={"content-type": "application/json"})
    assert response.status_code == 200
    assert http.get("/prompts").json()["mine"] == full


def test_an_unreadable_file_reads_as_nothing_saved(client):
    http, blocks = client
    blocks.parent.mkdir(parents=True)
    (blocks.parent / "prompts.json").write_text("{broken", encoding="utf-8")
    assert http.get("/prompts").json()["mine"] == []


def test_the_button_shows_unless_the_setting_turns_it_off(client, monkeypatch):
    http, _ = client
    off = {"plugins": {"enabled": ["hermes-genui"],
                       "entries": {"hermes-genui": {"settings": {"prompt_button": False}}}}}
    monkeypatch.setattr(http.api, "_hermes_config", lambda: {})
    assert http.get("/prompts").json()["shown"] is True
    monkeypatch.setattr(http.api, "_hermes_config", lambda: off)
    assert http.get("/prompts").json()["shown"] is False


@pytest.mark.parametrize(("config", "shown"), [
    ({}, True),
    ({"plugins": ["hermes-genui"]}, True),
    ({"plugins": {"entries": {"hermes-genui": {"settings": {"advanced_rendering": "on"}}}}}, True),
    ({"plugins": {"entries": {"hermes-genui": {"settings": {"prompt_button": True}}}}}, True),
    ({"plugins": {"entries": {"hermes-genui": {"settings": {"prompt_button": False}}}}}, False),
    ({"plugins": {"entries": {"hermes-genui": {"settings": {"prompt_button": "false"}}}}}, False),
    ({"plugins": {"entries": {"hermes-genui": {"config": {"prompt_button": False}}}}}, False),
    ({"plugins": {"entries": {"other": {"settings": {"prompt_button": False}}}}}, True),
])
def test_setting_reader(config, shown):
    spec = importlib.util.spec_from_file_location("hb_prompts_store_t", ROOT / "core" / "prompts" / "store.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.shown(config) is shown


def test_the_setting_sits_with_the_plugins_other_settings():
    text = (ROOT / "plugin.yaml").read_text(encoding="utf-8")
    block = text.split("config_schema:", 1)[1]
    assert "  prompt_button:\n    type: bool\n    default: true\n" in block
