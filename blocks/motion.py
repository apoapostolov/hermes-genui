"""motion: numbers that change over time, played like a film. Five kinds: lines that draw themselves through time,
bars that race and change places as they overtake, bubbles that move over two axes (and grow), a donut whose slices
change, and stacked bars that build up. The model names the items once and gives one frame of values per point in
time; the web side moves them from frame to frame, with a play button and a slider for the time."""

from .common import fmt_num, has_text, is_number, safe_text, with_unit
from .story import is_plain_number

KINDS = ("lines", "race", "bubbles", "donut", "stack")
# The kinds that keep one number per item and frame (bubbles keep [x, y, size]).
NUMBER_KINDS = ("lines", "race", "donut", "stack")
FRAMES_MIN, FRAMES_MAX = 2, 40
NAME_MAX, LABEL_MAX = 30, 16


def kind_of(block: dict) -> str | None:
    """Which kind a motion block is: the one it names, else the one its first value gives away; None when it has no
    value to tell by.

    {"kind": "Race"} → "race";  first value [120, 3.9, 200] → "bubbles";  first value 120 → "race"
    {"kind": "pie"} → "pie" (so the check can say it is not one)
    """
    named = block.get("kind")
    if has_text(named):
        return named.strip().lower()
    frames = block.get("frames")
    if not isinstance(frames, list):
        return None
    for frame in frames:
        values = frame.get("values") if isinstance(frame, dict) else None
        if not isinstance(values, list):
            continue
        for value in values:
            if isinstance(value, list):
                return "bubbles"
            if is_number(value):
                return "race"
    return None


def items_for(kind: str) -> tuple[int, int]:
    """How many items a kind takes, fewest and most: one line is a film too; lines, slices and stacked pieces have
    eight colours to wear; a race and bubbles write each name beside its mark, so they take more.

    "lines" → (1, 8);  "donut" → (2, 8);  "stack" → (2, 8);  "race" → (2, 12);  "bubbles" → (2, 12)
    """
    if kind == "lines":
        return 1, 8
    if kind in ("donut", "stack"):
        return 2, 8
    return 2, 12


def frame_label(frame: object) -> str:
    """A frame's label as text, "" when it has none: {"label": 2015} → "2015";  {"label": " Q1 "} → "Q1";  {} → "" """
    label = frame.get("label") if isinstance(frame, dict) else None
    if is_number(label):
        return fmt_num(label).replace(",", "")
    if has_text(label):
        return label.strip()
    return ""


def axis_label(axis: object) -> str:
    """What an axis measures, "" when it does not say: {"label": "Income", "unit": "$"} → "Income";  "Income" →
    "Income";  {"unit": "$"} → "" """
    if has_text(axis):
        return axis.strip()
    if isinstance(axis, dict) and has_text(axis.get("label")):
        return axis["label"].strip()
    return ""


def is_log(axis: object) -> bool:
    """Whether an axis asks for a log scale: {"label": "Income", "log": true} → True;  "Income" → False"""
    return isinstance(axis, dict) and axis.get("log") is True


def _bubble_problem(value: object, log_x: bool) -> str | None:
    """Why one bubble can't be drawn, or None: it is null (the item has no reading then) or [x, y] or [x, y, size].

    [120, 3.9, 200] → None;  None → None;  [120] → "each bubble is [x, y, size] ...";  [0, 4] on a log x → "x must
    be more than 0 on a log axis"
    """
    if value is None:
        return None
    good = isinstance(value, list) and len(value) in (2, 3) and all(is_plain_number(v) for v in value)
    if not good:
        return "each bubble is [x, y, size] (size optional), or null when it has no reading"
    if len(value) == 3 and value[2] < 0:
        return "a bubble's size is 0 or more"
    if log_x and value[0] <= 0:
        return "x must be more than 0 on a log axis"
    return None


def _bar_problem(value: object) -> str | None:
    """Why one racing bar, slice or stacked piece can't be drawn, or None.

    120 → None;  None → None;  -5 → "each value is ...";  "120" → same
    """
    if value is None:
        return None
    if not is_plain_number(value) or value < 0:
        return "each value is a number, 0 or more, or null when it has no reading (values below 0: kind lines)"
    return None


def _point_problem(value: object) -> str | None:
    """Why one reading on a line can't be drawn, or None: 120 → None;  -5 → None;  None → None;  "120" → "each ..." """
    if value is None or is_plain_number(value):
        return None
    return "each value is a number, or null when it has no reading"


def _value_problem(value: object, kind: str, log_x: bool) -> str | None:
    """Why one value can't be drawn in its kind of film, or None.

    (-5, "lines", False) → None;  (-5, "race", False) → "each value is a number, 0 or more, ..." (donut, stack too)
    ([120], "bubbles", False) → "each bubble is [x, y, size] ..."
    """
    if kind == "bubbles":
        return _bubble_problem(value, log_x)
    if kind == "lines":
        return _point_problem(value)
    return _bar_problem(value)


def _frame_problem(frame: object, kind: str, items: int, log_x: bool) -> str | None:
    """Why one frame can't be drawn, or None: it needs a short label and one value per item.

    ({"label": "2015", "values": [1, 2]}, "race", 3, False) → "values needs 3: one per item, in the items' order"
    """
    if not isinstance(frame, dict) or not frame_label(frame):
        return 'a frame needs a label: its point in time, like "2015"'
    if len(frame_label(frame)) > LABEL_MAX:
        return f"a frame's label is at most {LABEL_MAX} characters"
    values = frame.get("values")
    if not isinstance(values, list) or len(values) != items:
        return f"values needs {items}: one per item, in the items' order"
    for value in values:
        why = _value_problem(value, kind, log_x)
        if why:
            return why
    return None


def check_motion(block: dict, path: str) -> list[tuple[str, str]]:
    """A known kind, its named items (2-12; 1-8 lines), 2-40 frames each with one value per item, and for bubbles
    what x and y measure.

    {"kind": "race", "items": ["A", "B"], "frames": [{"label": "Jan", "values": [1, 2]}, {"label": "Feb", "values":
    [3, 1]}]} → []
    one frame only → [("0", "motion needs frames: 2-40, in time order")]
    """
    kind = kind_of(block)
    if kind not in KINDS:
        return [(path, "motion needs kind: lines, race, bubbles, donut or stack")]
    items = block.get("items")
    fewest, most = items_for(kind)
    named = isinstance(items, list) and all(has_text(name) and len(name.strip()) <= NAME_MAX for name in items)
    if not named or not fewest <= len(items) <= most:
        return [(path, f"motion needs items: {fewest}-{most} names of at most {NAME_MAX} characters")]
    if len({name.strip() for name in items}) != len(items):
        return [(path, "every item needs its own name")]
    frames = block.get("frames")
    if not isinstance(frames, list) or not FRAMES_MIN <= len(frames) <= FRAMES_MAX:
        return [(path, f"motion needs frames: {FRAMES_MIN}-{FRAMES_MAX}, in time order")]
    problems = []
    if kind == "bubbles" and not (axis_label(block.get("x")) and axis_label(block.get("y"))):
        problems.append((path, "bubbles needs x and y: {label, unit}, what each axis measures"))
    log_x = kind == "bubbles" and is_log(block.get("x"))
    for i, frame in enumerate(frames):
        why = _frame_problem(frame, kind, len(items), log_x)
        if why:
            problems.append((f"{path}.frames.{i}", why))
    return problems


def _first_and_last(frames: list, item: int) -> tuple[object, object]:
    """One item's first and last reading over the frames (None, None when it has none).

    frames with values [null, 4], [3, 5], [6, null] and item 0 → (3, 6)
    """
    readings = [frame["values"][item] for frame in frames
                if isinstance(frame, dict) and isinstance(frame.get("values"), list)
                and item < len(frame["values"]) and frame["values"][item] is not None]
    if not readings:
        return None, None
    return readings[0], readings[-1]


def text_motion(block: dict) -> str:
    """The title, the span of time, then each item's start and end.

    race, lines, donut, stack → "**Cups sold by shop** (Jan → Mar)\\n- North: 120 → 125 cups\\n- South: 90 → 190 cups"
    bubbles → "- North: Price 120 → 140 ₹, Rating 3.9 → 4.3"
    """
    kind = kind_of(block)
    items, frames = block.get("items"), block.get("frames")
    if kind not in KINDS or not isinstance(items, list) or not isinstance(frames, list) or len(frames) < 2:
        return ""
    span = f"{safe_text(frame_label(frames[0]), LABEL_MAX)} → {safe_text(frame_label(frames[-1]), LABEL_MAX)}"
    title = safe_text(block.get("title"))
    lines = [f"**{title}** ({span})" if title else span]
    for i, name in enumerate(items[:items_for(kind)[1]]):
        first, last = _first_and_last(frames, i)
        words = _change_words(block, kind, first, last)
        if words:
            lines.append(f"- {safe_text(name, NAME_MAX)}: {words}")
    return "\n".join(lines) if len(lines) > 1 else ""


def _change_words(block: dict, kind: str, first: object, last: object) -> str:
    """One item's change in words; "" when it has no reading that can be said.

    a kind of plain numbers, 120 and 125, unit "cups" → "120 → 125 cups"
    bubbles, [120, 3.9, 200] and [140, 4.3, 300] → "Price 120 → 140 ₹, Rating 3.9 → 4.3"
    """
    if kind in NUMBER_KINDS:
        if not (is_plain_number(first) and is_plain_number(last)):
            return ""
        return f"{fmt_num(first)} → {with_unit(fmt_num(last), safe_text(block.get('unit'), 12))}"
    if _bubble_problem(first, False) or _bubble_problem(last, False) or first is None or last is None:
        return ""
    parts = []
    for place, axis in enumerate((block.get("x"), block.get("y"))):
        unit = safe_text(axis.get("unit"), 12) if isinstance(axis, dict) else ""
        change = f"{fmt_num(first[place])} → {with_unit(fmt_num(last[place]), unit)}"
        parts.append(f"{safe_text(axis_label(axis), 30)} {change}".strip())
    return ", ".join(parts)
