"""story: a few slides to swipe through, each with a title, a line of words and something to look at: other blocks
(a chart, photos, a table: the slide's `children`, checked by core/check.py as any block is) or one small picture
that moves when the slide arrives (the model picks its kind and gives its numbers or words; the web side draws and
moves it), or `points`: a few lines shown one at a time. The web side makes the opening slide from the story's title,
and decides how each slide is laid out and moves; `theme` says what it is printed in."""

from .common import (
    NO_SEND,
    acts_before_the_model,
    catalog_icons,
    first_of,
    fmt_num,
    has_text,
    is_https,
    is_number,
    safe_text,
    with_unit,
)

# What the model is asked for. The web side draws a little more (70 and 180) and cuts anything longer between words.
TITLE_MAX, TEXT_MAX = 60, 160
# A story is at least two slides (one slide is a card, not a story) and at most twelve: the web side draws the
# first twelve, so a thirteenth would lose the button the last slide carries.
SLIDES_MIN, SLIDES_MAX = 2, 12
# The largest number a picture takes, either side of zero. Past it a line's scale overflows on the web side; no
# figure a person reads is that long.
NUMBER_MAX = 1e15
# The kinds of picture, and the other words models write for "kind".
KINDS = ("figure", "bars", "line", "flow", "photo", "icon")
KIND_FIELDS = ("kind", "show", "picture", "visual")
BARS_MIN, BARS_MAX = 2, 6
# How one slide gives way to the next, as in a presentation. Left out: the slides move sideways.
TRANSITIONS = ("slide", "fade", "zoom")
# The most blocks one slide holds: more would not fit a slide.
CHILDREN_MAX = 2
# A slide's points: the lines of an argument.
POINTS_MIN, POINTS_MAX = 1, 6
POINT_MAX = 110
LINE_MIN, LINE_MAX = 3, 24
STOPS_MIN, STOPS_MAX = 2, 5


def kind_of(slide: dict) -> str | None:
    """Which picture a slide shows: the kind it names, else the one its fields give away; None for words only, and
    the word itself when it names a kind there is none of (so the check can say so).

    {"kind": "Bars"} → "bars";  {"show": "figure", "value": 4} → "figure";  {"value": 4} → "figure"
    {"items": [...]} → "bars";  {"data": [1, 2, 3]} → "line";  {"stops": [...]} → "flow"
    {"image": "https://a/x.jpg"} → "photo";  {"icon": "sun"} → "icon";  {"title": "Hi"} → None
    {"kind": "video"} → "video"
    """
    for field in KIND_FIELDS:
        word = slide.get(field)
        if has_text(word):
            return word.strip().lower()
    if is_plain_number(slide.get("value")):
        return "figure"
    if isinstance(slide.get("items"), list):
        return "bars"
    if isinstance(slide.get("data"), list):
        return "line"
    if isinstance(slide.get("stops"), list):
        return "flow"
    if slide.get("image") is not None:
        return "photo"
    if has_text(slide.get("icon")):
        return "icon"
    return None


def is_plain_number(value: object) -> bool:
    """A number a picture can draw: not text, not NaN or infinite, and within NUMBER_MAX of zero.

    20000 → True;  -4.5 → True;  "20000" → False;  float("nan") → False;  float("inf") → False;  10**400 → False
    """
    if not is_number(value):
        return False
    if value != value:
        return False
    return abs(value) <= NUMBER_MAX


def stop_label(stop: object) -> str:
    """A flow stop's name, written as a word or as {label}: "Sun" → "Sun";  {"label": "Panel"} → "Panel";  5 → ""."""
    if isinstance(stop, dict):
        stop = stop.get("label")
    if has_text(stop):
        return stop.strip()
    return ""


def point_text(point: object) -> str:
    """A point as one line, written as a line or as {title, text}; "" for anything else.

    "Panels cost half" → "Panels cost half";  {"title": "Pune", "text": "opens in March"} → "Pune: opens in March"
    7 → ""
    """
    if has_text(point):
        return point.strip()
    if not isinstance(point, dict):
        return ""
    head = first_of(point, "title", "label", "head", limit=POINT_MAX)
    detail = first_of(point, "detail", "subtitle", "text", limit=POINT_MAX)
    if head and detail:
        return f"{head}: {detail}"
    return head or detail


def _points_problem(points: object) -> str | None:
    """Why a slide's points can't be shown, or None: ["Cheaper", "Faster"] → None
    "Cheaper" → "points is 1-6 short lines";  a line of 200 characters → "a point is at most 110 characters: ..." """
    good = isinstance(points, list) and POINTS_MIN <= len(points) <= POINTS_MAX and all(point_text(p) for p in points)
    if not good:
        return f"points is {POINTS_MIN}-{POINTS_MAX} short lines"
    if any(isinstance(p, str) and len(p.strip()) > POINT_MAX for p in points):
        return f"a point is at most {POINT_MAX} characters: one short line"
    return None


def _picture_problem(kind: str, slide: dict) -> str | None:
    """Why a slide's picture can't be drawn, or None when it can.

    ("figure", {"value": "lots"}) → "figure needs value: a number"
    ("bars", {"items": [{"label": "A", "value": 1}]}) → "bars needs 2-6 items, each {label, value: 0 or more}"
    ("line", {"data": [1, 2, 3], "x": ["a", "b"]}) → "x needs one label per number in data"
    ("flow", {"stops": ["Sun"]}) → "flow needs stops: 2-5 names in order"
    """
    if kind == "figure":
        if not is_plain_number(slide.get("value")):
            return "figure needs value: a number"
        return None
    if kind == "bars":
        items = slide.get("items")
        good = isinstance(items, list) and BARS_MIN <= len(items) <= BARS_MAX and all(_is_bar(it) for it in items)
        if not good:
            return f"bars needs {BARS_MIN}-{BARS_MAX} items, each {{label, value: 0 or more}}"
        return None
    if kind == "line":
        data = slide.get("data")
        good = isinstance(data, list) and LINE_MIN <= len(data) <= LINE_MAX and all(is_plain_number(v) for v in data)
        if not good:
            return f"line needs data: {LINE_MIN}-{LINE_MAX} numbers"
        labels = slide.get("x")
        if labels is not None and not (isinstance(labels, list) and len(labels) == len(data)):
            return "x needs one label per number in data"
        return None
    if kind == "flow":
        stops = slide.get("stops")
        good = isinstance(stops, list) and STOPS_MIN <= len(stops) <= STOPS_MAX and all(stop_label(s) for s in stops)
        if not good:
            return f"flow needs stops: {STOPS_MIN}-{STOPS_MAX} names in order"
        return None
    if kind == "photo":
        if not is_https(slide.get("image")):
            return "photo needs image: an https URL a tool returned"
        return None
    # An icon: one of the catalog's names, written exactly (the web side matches it as written).
    icon = slide.get("icon")
    if not (isinstance(icon, str) and icon in catalog_icons()):
        return "icon is one of: " + ", ".join(sorted(catalog_icons()))
    return None


def _is_bar(item: object) -> bool:
    """{"label": "Rent", "value": 20000} → True;  {"label": "Rent", "value": -5} → False;  {"value": 3} → False"""
    if not (isinstance(item, dict) and has_text(item.get("label")) and is_plain_number(item.get("value"))):
        return False
    return item["value"] >= 0


def _slide_problem(slide: object) -> str | None:
    """Why one slide can't be drawn, or None when it can: it needs a short title, words that fit, one or two blocks
    in `children` or a picture of a known kind with what that kind needs (children win when it has both), and a
    button (when it has one) that sends a plain message.

    {"title": "Paid back in year 6", "value": 6, "unit": "years"} → None
    {"text": "no title"} → "slide needs a title"
    {"title": "Hi", "kind": "video"} → "kind is one of figure, bars, line, flow, photo, icon (or leave it out ...)"
    {"title": "Hi", "button": {"label": "Go", "run": "/reset"}} → NO_SEND
    {"title": "Why now", "points": ["Cheaper", "Faster"]} → None;  {"title": "Hi", "points": []} → "points is ..."
    {"title": "Hi", "children": [chart]} → None;  {"title": "Hi", "children": []} → "children is 1-2 blocks"
    """
    if not isinstance(slide, dict) or not has_text(slide.get("title")):
        return "slide needs a title"
    if len(slide["title"].strip()) > TITLE_MAX:
        return f"title is at most {TITLE_MAX} characters"
    text = slide.get("text")
    if isinstance(text, str) and len(text.strip()) > TEXT_MAX:
        return f"text is at most {TEXT_MAX} characters: one or two short sentences"
    if "blocks" in slide:
        return "a slide's blocks go in children"
    if slide.get("points") is not None:
        why = _points_problem(slide["points"])
        if why:
            return why
    children = slide.get("children")
    if children is not None:
        # The blocks themselves are checked by core/check.py, as any block inside another is.
        if not isinstance(children, list) or not 1 <= len(children) <= CHILDREN_MAX:
            return f"children is 1-{CHILDREN_MAX} blocks"
    else:
        kind = kind_of(slide)
        if kind is not None:
            if kind not in KINDS:
                return "kind is one of " + ", ".join(KINDS) + " (or leave it out for words only)"
            why = _picture_problem(kind, slide)
            if why:
                return why
    button = slide.get("button")
    if button is not None:
        if not (isinstance(button, dict) and has_text(button.get("label")) and has_text(button.get("run"))):
            return "button needs label and run"
        if acts_before_the_model(button["run"]):
            return NO_SEND
    return None


def check_story(block: dict, path: str) -> list[tuple[str, str]]:
    """Two to twelve slides, a known transition when it names one, and every slide drawable (see _slide_problem).

    slides = [{"title": "Only one"}] → [("0", "story needs 2-12 slides")];  thirteen slides → the same
    slides = [{"title": "A"}, {"text": "no title"}] → [("0.slides.1", "slide needs a title")]
    transition = "spin" → [("0", "transition is one of slide, fade, zoom")]
    """
    slides = block.get("slides")
    if not isinstance(slides, list) or not SLIDES_MIN <= len(slides) <= SLIDES_MAX:
        return [(path, "story needs 2-12 slides")]
    problems = []
    if block.get("transition") is not None and block["transition"] not in TRANSITIONS:
        problems.append((path, "transition is one of " + ", ".join(TRANSITIONS)))
    for i, slide in enumerate(slides):
        why = _slide_problem(slide)
        if why:
            problems.append((f"{path}.slides.{i}", why))
    return problems


def _picture_words(kind: str | None, slide: dict) -> str:
    """A slide's picture in words, for apps that can't draw it; "" when there is nothing to say.

    figure {"value": 20000, "unit": "₹", "label": "saved a year"} → "20,000 ₹ saved a year"
    bars → "Paid once: 120,000 ₹ · Saved: 200,000 ₹";  line → "0 → 200,000 ₹";  flow → "Sun → Panel → Home"
    photo → its caption;  icon → ""
    """
    unit = safe_text(slide.get("unit"), 12)
    if kind == "figure" and is_plain_number(slide.get("value")):
        value = with_unit(fmt_num(slide["value"]), unit)
        label = safe_text(slide.get("label"), 60)
        return f"{value} {label}".strip()
    if kind == "bars" and isinstance(slide.get("items"), list):
        bars = [f"{safe_text(it.get('label'), 40)}: {with_unit(fmt_num(it['value']), unit)}"
                for it in slide["items"][:BARS_MAX] if _is_bar(it)]
        return " · ".join(bars)
    if kind == "line" and isinstance(slide.get("data"), list):
        numbers = [v for v in slide["data"] if is_plain_number(v)]
        if len(numbers) < 2:
            return ""
        return f"{fmt_num(numbers[0])} → {with_unit(fmt_num(numbers[-1]), unit)}"
    if kind == "flow" and isinstance(slide.get("stops"), list):
        names = [safe_text(stop_label(s), 30) for s in slide["stops"][:STOPS_MAX]]
        return " → ".join(name for name in names if name)
    if kind == "photo":
        return safe_text(slide.get("caption"), 80)
    return ""


def text_story(block: dict, pieces=None) -> str:
    """The title, then one numbered line per slide: "1. **Paid back in year 6** — The system costs ... (0 → 200,000 ₹)".
    `by` goes under the title and each of a slide's points on a line of its own, "   - Cheaper".
    A button's label follows its slide as "Next: Plan my rooftop". A slide's blocks follow its line as text, when
    the caller hands in `pieces` (hooks/text_fallback.py's walk: a list of blocks → their text pieces)."""
    slides = block.get("slides") if isinstance(block.get("slides"), list) else []
    lines = []
    number = 0
    for slide in slides[:SLIDES_MAX]:
        if not isinstance(slide, dict):
            continue
        title = first_of(slide, "title", limit=80)
        if not title:
            continue
        number += 1
        line = f"{number}. **{title}**"
        text = safe_text(slide.get("text"), 200)
        if text:
            line += f" — {text}"
        children = slide.get("children")
        points = slide.get("points") if isinstance(slide.get("points"), list) else []
        said = [f"   - {safe_text(point_text(p), POINT_MAX * 2)}" for p in points[:POINTS_MAX] if point_text(p)]
        inside = []
        if isinstance(children, list):
            if pieces is not None:
                inside = pieces(children[:CHILDREN_MAX])
        else:
            words = _picture_words(kind_of(slide), slide)
            if words:
                line += f" ({words})"
        inside = [*said, *inside]
        # The button's label ends the slide: on its line, or under the slide's blocks when it has some.
        next_words = ""
        button = slide.get("button")
        if isinstance(button, dict) and safe_text(button.get("label")):
            next_words = f"Next: {safe_text(button.get('label'), 40)}"
        if inside:
            lines += [line, *inside]
            if next_words:
                lines.append(next_words)
        elif next_words:
            lines.append(f"{line} {next_words}")
        else:
            lines.append(line)
    title = safe_text(block.get("title"))
    head = [f"**{title}**"] if title and lines else []
    by = safe_text(block.get("by"), 60)
    if head and by:
        head.append(by)
    return "\n".join(head + lines)
