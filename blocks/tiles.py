"""tiles: 2-8 cover cards, optionally interactive via ask or run.

A tile may also say what an option is worth weighing by: one short figure (value, with value_label under it), up to
three facts, a badge, and pick on the one recommended. The app then draws the block as option cards. Those fields are
never a reason to refuse a board: the app reads them leniently (a blank is no field, the first three whole facts and
the first pick are kept), and the text version here reads them the same way.
"""

from .common import NO_SEND, acts_before_the_model, has_text, is_number, safe_text
from .info_text import info_line

# The app's own limits for an option card (web/src/blocks/tiles/read.ts).
VALUE_MAX = 14
MAX_FACTS = 3


def check_tiles(block: dict, path: str) -> list[tuple[str, str]]:
    """2-8 cards, each with a title and something a tap does (ask fills the composer, run sends).

    items = [{"title": "Kyoto", "ask": "Plan Kyoto"}, {"title": "Nara"}] → [("0.items.1", "tile needs ...")]
    items[1] = {"title": "Nara", "ask": "/reset"} → [("0.items.1", NO_SEND)] (ask fills the composer, but the user
    may send it as it is)
    """
    items = block.get("items")
    if not isinstance(items, list) or not 2 <= len(items) <= 8:
        return [(path, "tiles needs 2-8 items")]
    problems = []
    for i, it in enumerate(items):
        if not (isinstance(it, dict) and has_text(it.get("title"))):
            problems.append((f"{path}.items.{i}", "tile needs a title"))
        elif acts_before_the_model(it.get("ask")) or acts_before_the_model(it.get("run")):
            problems.append((f"{path}.items.{i}", NO_SEND))
    return problems


def figure_of(item: dict) -> str:
    """An option card's figure as the app reads it: a number, or text of at most 14 characters; "" when the tile has
    none. Longer text is words, not a figure.

    {"value": "₹4,200"} → "₹4,200";  {"value": 4.6} → "4.6";  {"value": "A calm hill station with a lake"} → ""
    """
    value = item.get("value")
    if is_number(value):
        return safe_text(value)
    if not isinstance(value, str) or len(value.strip()) > VALUE_MAX:
        return ""
    return safe_text(value)


def figure_words(item: dict) -> str:
    """An option card's figure with the words under it, "" when it has no figure.

    {"value": "2 h", "value_label": "by road"} → "2 h by road";  {"value": 4.6} → "4.6";  {"title": "Plain"} → ""
    """
    figure = figure_of(item)
    if not figure:
        return ""
    label = safe_text(item.get("value_label"), 40)
    return f"{figure} {label}" if label else figure


def fact_halves(fact: object) -> tuple[str, str]:
    """One fact's label and value, each "" when it is missing. The app takes {label, value}, also {name, value} and
    {label, text}, or a pair.

    {"label": "Drive", "value": "2 h"} → ("Drive", "2 h");  ["Stay", "Cottage"] → ("Stay", "Cottage");
    {"label": "No value"} → ("No value", "");  "nonsense" → ("", "")
    """
    if isinstance(fact, list):
        label = fact[0] if len(fact) > 0 else None
        value = fact[1] if len(fact) > 1 else None
    elif isinstance(fact, dict):
        label = fact.get("label") if has_text(fact.get("label")) else fact.get("name")
        value = fact.get("text") if fact.get("value") in (None, "") else fact.get("value")
    else:
        return "", ""
    label_words = safe_text(label, 30) if isinstance(label, str) else ""
    return label_words, safe_text(value, 60)


def fact_words(item: dict) -> list[str]:
    """An option card's facts as "label: value": the first three that have both halves.

    {"facts": [{"label": "Stay", "value": "Cottage"}, {"label": "No value"}, ["Drive", "2 h"]]}
    → ["Stay: Cottage", "Drive: 2 h"]
    """
    facts = item.get("facts") if isinstance(item.get("facts"), list) else []
    words = []
    for fact in facts:
        label, value = fact_halves(fact)
        if label and value:
            words.append(f"{label}: {value}")
    return words[:MAX_FACTS]


def text_tiles(block: dict) -> str:
    """"- Arashiyama: Bamboo" per card; a card without a subtitle is just its title. An option card says its badge
    after its title ("recommended" for the pick without one; only the first pick counts), then its figure, its
    subtitle and its facts:

    "- Lonavala (My pick): 2 h by road · Lakes and forts · Stay: Cottage"
    """
    items = block.get("items") if isinstance(block.get("items"), list) else []
    lines = []
    picked = False
    for item in items[:8]:
        title = safe_text(item.get("title")) if isinstance(item, dict) else ""
        if not title:
            continue
        is_the_pick = item.get("pick") is True and not picked
        if is_the_pick:
            picked = True
        badge = safe_text(item.get("badge"), 30) if isinstance(item.get("badge"), str) else ""
        if not badge and is_the_pick:
            badge = "recommended"
        name = f"{title} ({badge})" if badge else title
        said = [figure_words(item), safe_text(item.get("subtitle")), *fact_words(item)]
        words = [part for part in said if part]
        lines.append(f"- {name}: {' · '.join(words)}" if words else f"- {name}")
        if details := info_line(item):
            lines.append(details)
    return "\n".join(lines)
