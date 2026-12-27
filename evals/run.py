"""Runs the prompt set against a model and scores what it draws, without Hermes.

The model gets what Hermes gives it in the Desktop app: the plugin's system-prompt section, the reminder its
pre_llm_call hook adds to a visual request, and the real show_blocks tool with today's guide. When the model calls
show_blocks, the plugin's own handler answers (a tag, or "Not drawn. Fix these..."), so the model can correct itself
the way it would in a chat. Boards are written to a temporary folder, never a Hermes profile.

Any OpenAI-compatible endpoint works (LM Studio, Ollama, OpenRouter, a cloud API). Standard library only:

    python3 evals/run.py --base-url http://localhost:1234/v1 --model gemma-4-12b
    python3 evals/run.py --model gemma-4-12b --only chart-line,none-capital
    python3 evals/run.py --model gemma-4-12b --block chart --markdown
    python3 evals/run.py --model gemma-4-12b --block chart --repeat 5
    OPENAI_API_KEY=... python3 evals/run.py --base-url https://api.example.com/v1 --model some-model

Every prompt is written to evals/results/<model>-<time>.jsonl as it finishes (with --repeat, every attempt); a summary
is printed at the end.
"""

import argparse
import importlib.util
import json
import os
import sys
import tempfile
import time
import tomllib
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROMPTS = ROOT / "evals" / "prompts" / "blocks.toml"
RESULTS = ROOT / "evals" / "results"

# Stands in for Hermes's own system prompt, which is much longer. --system-file replaces it with a real one.
# What Hermes says when a model stops oddly after tool calls (agent/conversation_loop.py), so the runner is no harsher
# than a real chat.
EMPTY_AFTER_TOOLS = ("You just executed tool calls but returned an empty response. Please process the tool "
                     "results above and continue with the task.")
DROPPED_CALL = ("Your previous turn indicated a tool call but none was included. Do not narrate a plan or "
                "restate intent — issue the actual tool call now to continue the task.")

BASE_SYSTEM = "You are Hermes, a helpful assistant. Answer the user's request."
SESSION = "eval-session"


def load_plugin():
    """Import the plugin folder as the package `hermes_genui`, the way Hermes (and tests/conftest.py) load it."""
    if "hermes_genui" in sys.modules:
        return sys.modules["hermes_genui"]
    spec = importlib.util.spec_from_file_location(
        "hermes_genui", ROOT / "__init__.py", submodule_search_locations=[str(ROOT)]
    )
    package = importlib.util.module_from_spec(spec)
    sys.modules["hermes_genui"] = package
    spec.loader.exec_module(package)
    return package


def load_prompts(path: Path = PROMPTS) -> list[dict]:
    return tomllib.loads(path.read_text(encoding="utf-8"))["prompt"]


def block_types(blocks: list) -> list[str]:
    """Every block's type, containers and what they hold included, in order.

    [{"type": "section", "children": [{"type": "chart"}]}, {"type": "source"}] → ["section", "chart", "source"]
    {"type": "tabs", "tabs": [{"children": [{"type": "table"}]}]} inside a list → ["tabs", "table"]
    {"type": "story", "slides": [{"title": "A", "children": [{"type": "chart"}]}]} inside a list → ["story", "chart"]
    """
    out: list[str] = []
    for block in blocks:
        if not isinstance(block, dict):
            continue
        out.append(str(block.get("type")))
        if isinstance(block.get("children"), list):
            out += block_types(block["children"])
        # A tab and a story's slide hold blocks too.
        parts = (block.get("tabs") or []) + (block.get("slides") or [])
        for part in parts:
            if isinstance(part, dict) and isinstance(part.get("children"), list):
                out += block_types(part["children"])
    return out


def chart_kinds(blocks: list) -> list[str]:
    """The kind of every chart on a board, nested ones included. A chart without a kind is a line."""
    found: list[str] = []
    for block in blocks:
        if not isinstance(block, dict):
            continue
        if block.get("type") == "chart":
            found.append(str(block.get("kind") or "line").lower())
        found += chart_kinds(block.get("children") or [])
        for tab in block.get("tabs") or []:
            if isinstance(tab, dict):
                found += chart_kinds(tab.get("children") or [])
    return found


def score(case: dict, boards: list[list]) -> tuple[bool, str]:
    """Whether the boards drawn for a prompt are what it expects, and why not.

    expect "none": nothing drawn.  Otherwise a board holds `expect` (or one of `alternatives`), every type in `also`,
    and, for a chart with `kind`, a chart of that kind.
    ({"expect": "none"}, []) → (True, "")
    ({"expect": "table"}, [[{"type": "chart"}]]) → (False, "drew chart, expected table")
    """
    drawn = [t for board in boards for t in block_types(board)]
    if case["expect"] == "none":
        return (not boards, "" if not boards else f"drew {', '.join(drawn)}, expected nothing")
    if not boards:
        return False, "nothing drawn"
    wanted = [case["expect"], *case.get("alternatives", [])]
    if not any(t in drawn for t in wanted):
        return False, f"drew {', '.join(drawn)}, expected {' or '.join(wanted)}"
    missing = [t for t in case.get("also", []) if t not in drawn]
    if missing:
        return False, f"missing {', '.join(missing)}"
    kind = case.get("kind")
    if kind and case["expect"] == "chart" and "chart" in drawn:
        kinds = [k for board in boards for k in chart_kinds(board)]
        if kind not in kinds:
            return False, f"chart kind {', '.join(kinds)}, expected {kind}"
    return True, ""


def post(base_url: str, api_key: str, body: dict, timeout: float) -> dict:
    request = urllib.request.Request(
        base_url.rstrip("/") + "/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key or 'none'}"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


class Plugin:
    """The plugin pieces the runner needs, with boards stored in a temporary folder."""

    def __init__(self) -> None:
        load_plugin()
        from hermes_genui.core import store
        from hermes_genui.hooks import prompt_section, visual_nudge
        from hermes_genui.tools import show_blocks

        self._tmp = tempfile.TemporaryDirectory(prefix="genui-eval-")
        store.default_root = lambda: Path(self._tmp.name)
        from hermes_genui.hooks import text_fallback

        self.section = prompt_section.drawing_rule({"platform": "local"})
        self.transform = text_fallback.text_only  # Hermes runs it on the final reply (transform_llm_output)
        self.nudge = visual_nudge.visual_nudge
        from hermes_genui.core.guide import GUIDE
        from hermes_genui.tools import block_guide

        self.guide = GUIDE
        self.handler = show_blocks.show_blocks
        self.handlers = {"show_blocks": show_blocks.show_blocks}
        schemas = [show_blocks.SHOW_BLOCKS_SCHEMA]
        if GUIDE == "menu":  # the menu guide (#42): fields come from block_guide
            self.handlers["block_guide"] = block_guide.block_guide
            schemas.append(block_guide.BLOCK_GUIDE_SCHEMA)
        self.tools = [{"type": "function", "function": {
            "name": s["name"], "description": s["description"], "parameters": s["parameters"]}} for s in schemas]
        self.tool = self.tools[0]

    def user_message(self, text: str) -> str:
        """The user's words, with the reminder Hermes adds beside a visual request in the Desktop app."""
        reminder = self.nudge(user_message=text, platform="local", session_id=SESSION)
        return f"{text}\n\n{reminder}" if reminder else text


def hermes_stand_in(name: str, arguments: str) -> str:
    """Answers for two real Hermes tools the runner doesn't have. skill_view gets the plugin's own recipe, as Hermes
    would load it; find_photos has no network here, so it says so."""
    if name == "find_photos":
        return "find_photos isn't available in this test. Draw the answer without photos."
    try:
        wanted = str(json.loads(arguments).get("name") or "")
    except (json.JSONDecodeError, AttributeError):
        wanted = ""
    recipe = ROOT / "recipes" / wanted.split(":")[-1] / "SKILL.md"
    if wanted and recipe.is_file():
        return recipe.read_text(encoding="utf-8")
    return f"No skill named {wanted!r} here."


def run_case(case: dict, plugin: Plugin, args: argparse.Namespace, system: str) -> dict:
    """One prompt, start to finish: model turns until it answers in text or runs out of turns."""
    messages = [
        {"role": "system", "content": f"{system}\n\n## Plugin Context: hermes-genui\n{plugin.section}"},
        {"role": "user", "content": plugin.user_message(case["text"])},
    ]
    calls: list[dict] = []
    boards: list[list] = []
    usage = {"prompt_tokens": 0, "completion_tokens": 0}
    reply, error = "", ""
    ending: dict = {}
    nudges = 0
    started = time.monotonic()
    for _ in range(args.max_turns):
        body = {"model": args.model, "messages": messages, "tools": plugin.tools, "max_tokens": args.max_tokens}
        if args.temperature is not None:
            body["temperature"] = args.temperature
        try:
            response = post(args.base_url, args.api_key, body, args.timeout)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            error = f"request failed: {exc}"
            break
        for key in usage:
            usage[key] += int((response.get("usage") or {}).get(key) or 0)
        message = response["choices"][0]["message"]
        tool_calls = message.get("tool_calls") or []
        messages.append({k: v for k, v in message.items() if k in ("role", "content", "tool_calls")})
        finish = response["choices"][0].get("finish_reason")
        if not tool_calls and not (message.get("content") or "").strip() and (calls or finish == "tool_calls"):
            # Hermes re-prompts an empty answer after tool calls, or a tool call that went missing
            nudges += 1
            messages.append({"role": "user", "content": DROPPED_CALL if finish == "tool_calls" else EMPTY_AFTER_TOOLS})
            continue
        if not tool_calls:
            reply = message.get("content") or ""
            # How the last turn ended, to tell an empty reply's causes apart (a stop, a length cut, text in reasoning).
            ending = {"finish": response["choices"][0].get("finish_reason"),
                      "reasoning_chars": len(str(message.get("reasoning_content") or message.get("reasoning") or "")),
                      "completion_tokens": int((response.get("usage") or {}).get("completion_tokens") or 0)}
            break
        for call in tool_calls:
            name = call["function"]["name"]
            if name == "block_guide" and name in plugin.handlers:
                try:
                    params = json.loads(call["function"].get("arguments") or "{}")
                except json.JSONDecodeError:
                    params = {}
                result = plugin.handlers[name](params if isinstance(params, dict) else {})
                calls.append({"tool": name, "drawn": False, "result": result[:200],
                              "asked": params.get("blocks") if isinstance(params, dict) else None})
            elif name in ("skill_view", "find_photos"):
                result = hermes_stand_in(name, call["function"].get("arguments") or "{}")
                calls.append({"tool": name, "drawn": False, "result": result[:200]})
            elif name != "show_blocks":
                result = f"Unknown tool {name}. The tools here are {', '.join(plugin.handlers)}."
                calls.append({"tool": name, "drawn": False, "result": result})
            else:
                try:
                    params = json.loads(call["function"].get("arguments") or "{}")
                except json.JSONDecodeError:
                    params = None
                result = (plugin.handler(params, session_id=SESSION) if isinstance(params, dict)
                          else "Not drawn. Fix these and call show_blocks again:\n- arguments: not valid JSON")
                drawn = "::blocks{" in result
                if drawn:
                    boards.append(params["blocks"] if isinstance(params["blocks"], list) else [params["blocks"]])
                calls.append({"tool": name, "drawn": drawn, "result": result[:600],
                              "types": block_types(params.get("blocks") or []) if isinstance(params, dict) else []})
            messages.append({"role": "tool", "tool_call_id": call.get("id", ""), "content": result})
    raw_reply = reply
    if reply.strip():  # Hermes skips the hook for an empty reply
        reply = plugin.transform(response_text=reply, platform="local", session_id=SESSION) or reply
    passed, why = score(case, boards) if not error else (False, error)
    if not boards and "::blocks{" in reply:
        why = (why + "; " if why else "") + "made up a tag without calling show_blocks"
    tries = [c for c in calls if c["tool"] == "show_blocks"]
    return {
        "id": case["id"], "expect": case["expect"], "passed": passed, "why": why,
        "drawn_types": [t for board in boards for t in block_types(board)],
        "show_blocks_calls": len(tries),
        "guide_calls": sum(c["tool"] == "block_guide" for c in calls),
        "first_try_valid": bool(tries) and tries[0]["drawn"],
        "tag_in_reply": ("::blocks{" in reply) if boards else None,
        "made_up_tag": "::blocks{" in reply and not boards,
        "prompt_tokens": usage["prompt_tokens"], "completion_tokens": usage["completion_tokens"],
        "seconds": round(time.monotonic() - started, 1),
        "calls": calls, "reply": reply[:1500], "error": error, "ending": ending, "nudges": nudges,
        "tag_added_by_plugin": reply != raw_reply,
    }


def involves(case: dict, blocks: set[str]) -> bool:
    """Whether a prompt is about one of these blocks: as its expect, an alternative or an also.

    ({"expect": "list", "alternatives": ["chart"]}, {"chart"}) → True;  ({"expect": "none"}, {"chart"}) → False
    """
    return bool(blocks & {case["expect"], *case.get("alternatives", []), *case.get("also", [])})


def by_prompt(rows: list[dict]) -> list[list[dict]]:
    """The rows in order, one group per prompt. Attempts are numbered from 1, so a 1 (or no number) starts a group.

    With --repeat 2, attempts numbered 1, 2, 1, 2 → [[1, 2], [1, 2]];  without it, two rows → [[row], [row]]
    """
    groups: list[list[dict]] = []
    for row in rows:
        if row.get("attempt", 1) == 1:
            groups.append([])
        groups[-1].append(row)
    return groups


def passes(attempts: list[dict]) -> str:
    """How many of the attempts passed: "3/5"."""
    return f"{sum(r['passed'] for r in attempts)}/{len(attempts)}"


def reasons(attempts: list[dict]) -> str:
    """The attempts' whys, each once with its count: "2x nothing drawn; 1x missing kpis"."""
    return "; ".join(f"{count}x {why}" for why, count in Counter(r["why"] for r in attempts if r["why"]).items())


def steady(prompts: list[list[dict]]) -> int:
    """How many prompts passed on every attempt."""
    return sum(all(r["passed"] for r in attempts) for attempts in prompts)


def mean(attempts: list[dict], key: str) -> float:
    return sum(r[key] for r in attempts) / len(attempts)


def markdown(rows: list[dict], model: str, blocks: str = "") -> str:
    """The summary as a Markdown table, to paste into a pull request.

    → "**gemma-4-12b**: 9/10 passed, first call valid 7/9 ..." then a row per prompt
    With --repeat 5: "**gemma-4-12b**: 41/50 attempts passed, 6/10 prompts passed every time, first call valid ..."
    """
    tried = [r for r in rows if r["show_blocks_calls"]]
    prompts = by_prompt(rows)
    repeat = max((len(p) for p in prompts), default=1)
    passed = f"{passes(rows)} passed"
    if repeat > 1:
        passed = f"{passes(rows)} attempts passed, {steady(prompts)}/{len(prompts)} prompts passed every time"
    head = (f"**{model}**{f' (blocks: {blocks})' if blocks else ''}: {passed}, "
            f"first call valid {sum(r['first_try_valid'] for r in tried)}/{len(tried)}, "
            f"made-up tags {sum(r['made_up_tag'] for r in rows)}, {time.strftime('%Y-%m-%d')}")
    lines = [head, "", "| prompt | expect | drew | pass | calls | why |", "|---|---|---|---|---|---|"]
    for attempts in prompts:
        r = attempts[0]
        drew = ", ".join(dict.fromkeys(t for a in attempts for t in a["drawn_types"])) or "–"
        if repeat > 1:
            result, calls, why = passes(attempts), f"{mean(attempts, 'show_blocks_calls'):.1f}", reasons(attempts)
        else:
            result, calls, why = "✅" if r["passed"] else "❌", r["show_blocks_calls"], r["why"] or ""
        lines.append(f"| {r['id']} | {r['expect']} | {drew} | {result} | {calls} | {why} |")
    if repeat > 1:
        lines += ["", f"{repeat} attempts per prompt; calls is the average per attempt."]
    return "\n".join(lines)


def summary(rows: list[dict]) -> str:
    """The table printed at the end: one line per prompt, then the totals. With --repeat, a prompt's line says how many
    of its attempts passed, and the totals count attempts."""
    prompts = by_prompt(rows)
    repeat = max((len(p) for p in prompts), default=1)
    lines = [f"{'id':<26} {'pass':<5} {'calls':>5} {'1st ok':>6} {'tokens':>7} {'secs':>6}  why"]
    for attempts in prompts:
        if repeat > 1:
            called = [r for r in attempts if r["show_blocks_calls"]]
            first = f"{sum(r['first_try_valid'] for r in called)}/{len(called)}" if called else "-"
            lines.append(f"{attempts[0]['id']:<26} {passes(attempts):<5} {mean(attempts, 'show_blocks_calls'):>5.1f} "
                         f"{first:>6} {mean(attempts, 'prompt_tokens'):>7.0f} {mean(attempts, 'seconds'):>6.1f}  "
                         f"{reasons(attempts)}")
            continue
        r = attempts[0]
        first = "-" if not r["show_blocks_calls"] else ("yes" if r["first_try_valid"] else "no")
        lines.append(f"{r['id']:<26} {'yes' if r['passed'] else 'NO':<5} {r['show_blocks_calls']:>5} {first:>6} "
                     f"{r['prompt_tokens']:>7} {r['seconds']:>6}  {r['why']}")
    n = len(rows)
    drawing = [r for r in rows if r["expect"] != "none"]
    quiet = [r for r in rows if r["expect"] == "none"]
    tried = [r for r in rows if r["show_blocks_calls"]]
    drew = [r for r in rows if r["drawn_types"]]

    def pct(part: int, whole: int) -> str:
        return f"{part}/{whole} ({100 * part // whole}%)" if whole else "-"

    if repeat > 1:
        lines += [
            "",
            f"{repeat} attempts per prompt: the totals count attempts; calls, tokens and secs above are averages.",
            f"prompts passed every time: {pct(steady(prompts), len(prompts))}",
        ]
    lines += [
        "",
        f"passed:                 {pct(sum(r['passed'] for r in rows), n)}",
        f"  should draw, did right: {pct(sum(r['passed'] for r in drawing), len(drawing))}",
        f"  should not draw, didn't: {pct(sum(r['passed'] for r in quiet), len(quiet))}",
        f"first show_blocks call valid: {pct(sum(r['first_try_valid'] for r in tried), len(tried))}",
        f"tried but never drew:   {pct(sum(1 for r in tried if not r['drawn_types']), len(tried))}",
        f"tag pasted in reply:    {pct(sum(bool(r['tag_in_reply']) for r in drew), len(drew))}",
        f"made-up tag, no board:  {pct(sum(r['made_up_tag'] for r in rows), n)}",
        f"mean prompt tokens:     {sum(r['prompt_tokens'] for r in rows) // max(n, 1)}",
        f"mean seconds:           {sum(r['seconds'] for r in rows) / max(n, 1):.1f}",
    ]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--base-url", default=os.environ.get("EVAL_BASE_URL", "http://localhost:1234/v1"))
    parser.add_argument("--model", required=True)
    parser.add_argument("--api-key", default=os.environ.get("EVAL_API_KEY") or os.environ.get("OPENAI_API_KEY", ""))
    parser.add_argument("--prompts", type=Path, default=PROMPTS)
    parser.add_argument("--only", default="", help="comma-separated prompt ids")
    parser.add_argument("--block", default="", help="comma-separated block types: only the prompts about them")
    parser.add_argument("--repeat", type=int, default=1, metavar="N",
                        help="run each prompt N times and show how many passed (default 1)")
    parser.add_argument("--markdown", action="store_true", help="also print the summary as a Markdown table")
    parser.add_argument("--system-file", type=Path, help="a real Hermes system prompt to use instead of the stand-in")
    parser.add_argument("--max-turns", type=int, default=5,
                        help="model calls per prompt (block_guide and retries included)")
    parser.add_argument("--temperature", type=float, help="default: the server's setting for the model")
    parser.add_argument("--max-tokens", type=int, default=12000, help="per model call, thinking included")
    parser.add_argument("--timeout", type=float, default=600)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--guide", choices=("menu", "full"), default="menu",
                        help="the block guide: menu + block_guide (the default), or the full guide")
    args = parser.parse_args()
    if args.repeat < 1:
        parser.error(f"--repeat must be 1 or more, not {args.repeat}")

    cases = load_prompts(args.prompts)
    if args.only:
        wanted = {s.strip() for s in args.only.split(",") if s.strip()}
        cases = [c for c in cases if c["id"] in wanted]
    if args.block:
        chosen = {s.strip() for s in args.block.split(",") if s.strip()}
        cases = [c for c in cases if involves(c, chosen)]
    if not cases:
        sys.exit("no prompts match --only / --block")
    system = args.system_file.read_text(encoding="utf-8") if args.system_file else BASE_SYSTEM
    os.environ["HERMES_GENUI_GUIDE"] = args.guide  # read when the plugin loads
    plugin = Plugin()
    described = sum(len(tool["function"]["description"]) for tool in plugin.tools)
    print(f"guide: {plugin.guide}, tool descriptions: {described:,} characters", flush=True)
    out = args.out or RESULTS / f"{args.model.replace('/', '_')}-{time.strftime('%Y%m%d-%H%M%S')}.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)

    rows = []
    with out.open("w", encoding="utf-8") as sink:
        for i, case in enumerate(cases, 1):
            attempts = []
            for attempt in range(1, args.repeat + 1):
                row = run_case(case, plugin, args, system)
                if args.repeat > 1:
                    row["attempt"] = attempt
                attempts.append(row)
                sink.write(json.dumps(row, ensure_ascii=False) + "\n")
                sink.flush()
            rows += attempts
            if args.repeat > 1:
                why = reasons(attempts)
                result = f"{passes(attempts)} passed{', ' + why if why else ''}"
            else:
                result = "pass" if row["passed"] else "FAIL " + row["why"]
            print(f"[{i}/{len(cases)}] {row['id']}: {result}", flush=True)
    print()
    print(summary(rows))
    if args.markdown:
        print("\n" + markdown(rows, args.model, args.block))
    print(f"\ndetails: {out}")


if __name__ == "__main__":
    main()
