"""The prompt set's format (evals/prompts/blocks.toml) and the runner's scoring, checked without calling any model."""

import importlib
import importlib.util
import json
import re
import sys
import tomllib
import urllib.error
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PROMPTS = ROOT / "evals" / "prompts" / "blocks.toml"
KEYS = {"id", "text", "expect", "alternatives", "also", "kind", "from"}


def _runner():
    spec = importlib.util.spec_from_file_location("genui_eval_run", ROOT / "evals" / "run.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _block_kinds() -> set[str]:
    return {entry["kind"] for entry in json.loads((ROOT / "core" / "catalog.json").read_text())["blocks"]}


def _chart_kinds() -> tuple[str, ...]:
    text = (ROOT / "blocks" / "chart.py").read_text()
    return tuple(re.findall(r'"(\w+)"', re.search(r"CHART_KINDS = \(([^)]*)\)", text).group(1)))


def test_every_prompt_is_well_formed():
    prompts = tomllib.loads(PROMPTS.read_text(encoding="utf-8"))["prompt"]
    kinds = _block_kinds()
    ids = [p.get("id") for p in prompts]
    assert len(ids) == len(set(ids)), "ids must be unique"
    for p in prompts:
        where = p.get("id", p)
        assert not set(p) - KEYS, f"{where}: unknown keys {sorted(set(p) - KEYS)}"
        assert isinstance(p.get("id"), str) and re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", p["id"]), where
        assert isinstance(p.get("text"), str) and p["text"].strip(), f"{where}: text is required"
        assert p.get("expect") == "none" or p.get("expect") in kinds, f"{where}: expect {p.get('expect')!r}"
        for key in ("alternatives", "also"):
            assert all(t in kinds for t in p.get(key, [])), f"{where}: {key} names an unknown block"
        if "kind" in p:
            assert p["expect"] == "chart" and p["kind"] in _chart_kinds(), f"{where}: kind {p['kind']!r}"
        if p["expect"] == "none":
            assert not ({"alternatives", "also", "kind"} & set(p)), f"{where}: nothing else goes with none"


def test_the_set_covers_drawing_and_not_drawing():
    prompts = tomllib.loads(PROMPTS.read_text(encoding="utf-8"))["prompt"]
    assert sum(p["expect"] == "none" for p in prompts) >= 3
    assert sum(p["expect"] != "none" for p in prompts) >= 10


def test_block_types_walk_containers_and_tabs():
    run = _runner()
    board = [
        {"type": "section", "children": [{"type": "chart", "kind": "bar"}]},
        {"type": "tabs", "tabs": [{"label": "A", "children": [{"type": "table"}]}]},
        {"type": "source"},
    ]
    assert run.block_types(board) == ["section", "chart", "tabs", "table", "source"]
    assert run.chart_kinds(board) == ["bar"]
    assert run.chart_kinds([{"type": "chart"}]) == ["line"]


def test_score():
    run = _runner()
    assert run.score({"expect": "none"}, []) == (True, "")
    assert run.score({"expect": "none"}, [[{"type": "table"}]]) == (False, "drew table, expected nothing")
    assert run.score({"expect": "table"}, []) == (False, "nothing drawn")
    assert run.score({"expect": "table"}, [[{"type": "chart"}]]) == (False, "drew chart, expected table")
    assert run.score({"expect": "list", "alternatives": ["chart"]}, [[{"type": "chart"}]]) == (True, "")
    assert run.score({"expect": "chart", "also": ["kpis"]}, [[{"type": "chart"}]]) == (False, "missing kpis")
    combo = {"expect": "chart", "kind": "combo"}
    assert run.score(combo, [[{"type": "chart", "kind": "bar"}]]) == (False, "chart kind bar, expected combo")
    assert run.score(combo, [[{"type": "row"}], [{"type": "chart", "kind": "combo"}]]) == (True, "")


def test_involves_and_markdown():
    run = _runner()
    assert run.involves({"expect": "list", "alternatives": ["chart"]}, {"chart"})
    assert run.involves({"expect": "chart", "also": ["kpis"]}, {"kpis"})
    assert not run.involves({"expect": "none"}, {"chart"})
    row = {"id": "table-phones", "expect": "table", "drawn_types": ["table"], "passed": True, "why": "",
           "show_blocks_calls": 1, "first_try_valid": True, "made_up_tag": False}
    text = run.markdown([row], "gemma-4-12b", "table")
    assert text.startswith("**gemma-4-12b** (blocks: table): 1/1 passed, first call valid 1/1, made-up tags 0")
    assert "| table-phones | table | table | ✅ | 1 |  |" in text


TABLE = {"type": "table", "columns": ["Phone", "Price"], "rows": [["iPhone 17", "$799"], ["Pixel 10", "$799"]]}
CHART = {"type": "chart", "kind": "bar", "x": ["Jan", "Feb"], "series": [{"name": "Rs", "data": [2100, 1950]}]}

# What the fake model does on each attempt at a prompt. "retry" sends a table with no rows, is refused, then fixes it.
MOVES = {
    "always right": ["table", "table", "table", "table"],
    "sometimes right": ["table", "words", "retry", "down"],
    "always wrong": ["chart", "chart", "chart", "chart"],
}
PROMPTS_TOML = """
[[prompt]]
id = "table-good"
text = "always right"
expect = "table"

[[prompt]]
id = "table-mixed"
text = "sometimes right"
expect = "table"

[[prompt]]
id = "table-bad"
text = "always wrong"
expect = "table"
"""


def _run_main(monkeypatch, tmp_path, *options):
    """Runs the whole runner against a fake model. Every reply costs 100 prompt tokens. → the rows it wrote."""
    run = _runner()
    # The runner sets both of these: monkeypatch puts them back afterwards.
    monkeypatch.setenv("HERMES_GENUI_GUIDE", "menu")
    run.load_plugin()
    store = importlib.import_module("hermes_genui.core.store")
    monkeypatch.setattr(store, "default_root", store.default_root)
    moves = {text: iter(each) for text, each in MOVES.items()}

    def answer(content="", board=None):
        message = {"role": "assistant", "content": content}
        if board:
            call = {"name": "show_blocks", "arguments": json.dumps({"blocks": [board]})}
            message["tool_calls"] = [{"id": "1", "type": "function", "function": call}]
        return {"choices": [{"message": message, "finish_reason": "tool_calls" if board else "stop"}],
                "usage": {"prompt_tokens": 100, "completion_tokens": 10}}

    def fake_post(base_url, api_key, body, timeout):
        last = body["messages"][-1]
        if last["role"] == "tool":
            return answer(board=TABLE) if last["content"].startswith("Not drawn") else answer("Here it is.")
        move = next(moves[last["content"].split("\n")[0]])
        if move == "down":
            raise urllib.error.URLError("server down")
        if move == "words":
            return answer("The iPhone 17 costs $799.")
        return answer(board={"table": TABLE, "chart": CHART, "retry": {"type": "table"}}[move])

    monkeypatch.setattr(run, "post", fake_post)
    prompts, out = tmp_path / "prompts.toml", tmp_path / "out.jsonl"
    prompts.write_text(PROMPTS_TOML, encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["run.py", "--model", "fake", "--prompts", str(prompts), "--out", str(out),
                                      *options])
    run.main()
    return [json.loads(line) for line in out.read_text(encoding="utf-8").splitlines()]


def test_repeat_shows_how_many_attempts_passed(monkeypatch, tmp_path, capsys):
    rows = _run_main(monkeypatch, tmp_path, "--repeat", "4", "--markdown")
    assert [(r["id"], r["attempt"], r["passed"]) for r in rows] == [
        ("table-good", 1, True), ("table-good", 2, True), ("table-good", 3, True), ("table-good", 4, True),
        ("table-mixed", 1, True), ("table-mixed", 2, False), ("table-mixed", 3, True), ("table-mixed", 4, False),
        ("table-bad", 1, False), ("table-bad", 2, False), ("table-bad", 3, False), ("table-bad", 4, False),
    ]
    printed = capsys.readouterr().out
    lines = printed.splitlines()
    mixed_why = "1x nothing drawn; 1x request failed: <urlopen error server down>"
    assert "[1/3] table-good: 4/4 passed" in lines
    assert f"[2/3] table-mixed: 2/4 passed, {mixed_why}" in lines
    assert "[3/3] table-bad: 0/4 passed, 4x drew chart, expected table" in lines
    # table-mixed: show_blocks calls 1 + 0 + 2 + 0 = 3, so 0.8 per attempt; of the two attempts that called it, one was
    # valid first time; prompt tokens 200 + 100 + 300 + 0 = 600, so 150 per attempt. The seconds vary.
    table = {line.split()[0]: line.split() for line in lines if line.startswith("table-")}
    assert table["table-good"][1:5] == ["4/4", "1.0", "4/4", "200"]
    assert table["table-mixed"][1:5] == ["2/4", "0.8", "1/2", "150"]
    assert table["table-bad"][1:5] == ["0/4", "1.0", "4/4", "200"]
    assert "prompts passed every time: 1/3 (33%)" in lines
    assert "passed:                 6/12 (50%)" in lines
    assert "first show_blocks call valid: 9/10 (90%)" in lines
    assert "**fake**: 6/12 attempts passed, 1/3 prompts passed every time, first call valid 9/10" in printed
    assert "| table-good | table | table | 4/4 | 1.0 |  |" in lines
    assert f"| table-mixed | table | table | 2/4 | 0.8 | {mixed_why} |" in lines
    assert "| table-bad | table | chart | 0/4 | 1.0 | 4x drew chart, expected table |" in lines


def test_without_repeat_each_prompt_runs_once_and_reads_as_before(monkeypatch, tmp_path, capsys):
    rows = _run_main(monkeypatch, tmp_path, "--markdown")
    assert [(r["id"], r["passed"]) for r in rows] == [("table-good", True), ("table-mixed", True), ("table-bad", False)]
    assert not any("attempt" in r for r in rows)
    printed = capsys.readouterr().out
    lines = printed.splitlines()
    assert "[1/3] table-good: pass" in lines
    assert "[3/3] table-bad: FAIL drew chart, expected table" in lines
    assert "passed:                 2/3 (66%)" in lines
    assert "**fake**: 2/3 passed, first call valid 3/3" in printed
    assert "| table-bad | table | chart | ❌ | 1 | drew chart, expected table |" in lines
    assert "attempt" not in printed and "every time" not in printed


@pytest.mark.parametrize("count", ["0", "-1"])
def test_repeat_below_one_is_refused_before_anything_runs(monkeypatch, tmp_path, capsys, count):
    with pytest.raises(SystemExit) as stopped:
        _run_main(monkeypatch, tmp_path, "--repeat", count)
    assert stopped.value.code == 2
    assert f"--repeat must be 1 or more, not {count}" in capsys.readouterr().err
    assert not (tmp_path / "out.jsonl").exists()
