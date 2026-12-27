"""drawing: a picture the model draws itself as SVG (a diagram, a scene, a small animation), for what no other block
shows. The web side shows it as an image, and a browser runs no script and loads nothing from outside for an image.
This check refuses those things up front all the same, so the model can mend its drawing in the same turn rather
than have it shown with parts missing."""

import re
from xml.etree import ElementTree

from .common import has_text, safe_text

SVG_MAX = 20000
# The caption the model is asked for is 160; one that runs longer is shown cut at a word, never refused: a refusal
# would make the model write the whole drawing again for the sake of a few words.
CAPTION_MAX = 240

# What a drawing may not hold, each with the words the model is told. Looked for in the text as written, whatever the
# letter case.
REFUSED = (
    (re.compile(r"<!\s*(DOCTYPE|ENTITY)", re.IGNORECASE), "no DOCTYPE or ENTITY: start with <svg"),
    (re.compile(r"<\s*script", re.IGNORECASE), "no <script>: a drawing runs no code"),
    (re.compile(r"<\s*foreignObject", re.IGNORECASE), "no <foreignObject>: draw with shapes and <text>"),
    (re.compile(r"<\s*(image|iframe|embed|object|audio|video)\b", re.IGNORECASE),
     "no <image> or other outside content: draw with shapes"),
    (re.compile(r"\son\w+\s*=", re.IGNORECASE), "no event handlers (onclick, onload ...)"),
    (re.compile(r"javascript\s*:", re.IGNORECASE), "no javascript: links"),
    (re.compile(r"@import", re.IGNORECASE), "no @import: nothing is loaded from outside"),
    (re.compile(r"url\(\s*['\"]?\s*(?!#)", re.IGNORECASE), "url(...) may only point inside the drawing: url(#id)"),
    (re.compile(r"href\s*=\s*['\"]\s*(?!#)", re.IGNORECASE), "href may only point inside the drawing: #id"),
)


PLAIN_NUMBER = re.compile(r"[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?")


def is_view_box(value: object) -> bool:
    """Whether a viewBox gives the drawing a shape: four numbers, the last two (its width and height) above 0. The
    page asks the same (web/src/blocks/drawing/clean.ts sizeOf), so what passes here is shown there.

    "0 0 400 240" → yes;  "0,0,400,240" → yes;  "0 0 1e3 4" → yes
    "0 0 400" → no;  "auto" → no;  "0 0 0 10" → no;  "0 0 1_000 10" → no;  None → no
    """
    if not isinstance(value, str):
        return False
    parts = re.split(r"[\s,]+", value.strip())
    if len(parts) != 4:
        return False
    # Plain numbers only: Python's own float() would also take "1_000", "inf" and "nan", which the page does not.
    if not all(PLAIN_NUMBER.fullmatch(part) for part in parts):
        return False
    return float(parts[2]) > 0 and float(parts[3]) > 0


def svg_problem(svg: object) -> str | None:
    """Why an SVG can't be shown, or None when it can: one well-formed <svg> with a viewBox, of at most 20000
    characters, holding no code and nothing from outside.

    '<svg viewBox="0 0 10 10"><circle r="4"/></svg>' → None
    '<svg viewBox="0 0 10 10"><script>x()</script></svg>' → "no <script>: a drawing runs no code"
    '<svg><circle r="4"/></svg>' → "svg needs a viewBox of four numbers, like viewBox=\\"0 0 400 240\\""
    '<svg viewBox="0 0 10 10"><circle></svg>' → "svg is not well-formed: mismatched tag ..."
    """
    if not has_text(svg) or not svg.strip().lower().startswith("<svg"):
        return "drawing needs svg: one <svg viewBox=...>...</svg>"
    if len(svg) > SVG_MAX:
        return f"svg is at most {SVG_MAX} characters: draw it simpler"
    for pattern, why in REFUSED:
        if pattern.search(svg):
            return why
    try:
        root = ElementTree.fromstring(svg.strip())
    except ElementTree.ParseError as error:
        return f"svg is not well-formed: {error}"
    if root.tag.rsplit("}", 1)[-1] != "svg":
        return "drawing needs svg: one <svg viewBox=...>...</svg>"
    if not is_view_box(root.get("viewBox")):
        return 'svg needs a viewBox of four numbers, like viewBox="0 0 400 240"'
    return None


def check_drawing(block: dict, path: str) -> list[tuple[str, str]]:
    """An SVG that can be shown (see svg_problem) and, when given, a caption of at most 160 characters.

    {"svg": '<svg viewBox="0 0 10 10"><circle r="4"/></svg>', "caption": "A dot"} → []
    """
    why = svg_problem(block.get("svg"))
    if why:
        return [(f"{path}.svg", why)]
    caption = block.get("caption")
    if caption is not None and not isinstance(caption, str):
        return [(f"{path}.caption", "caption is text")]
    return []


def text_drawing(block: dict) -> str:
    """A drawing can't be said in text: its title and caption stand for it, "" when it has neither.

    {"title": "Day and night", "caption": "The Earth turns once a day."} → "**Day and night** — The Earth turns ..."
    """
    title, caption = safe_text(block.get("title")), safe_text(block.get("caption"), CAPTION_MAX)
    if title and caption:
        return f"**{title}** — {caption}"
    if title:
        return f"**{title}**"
    return caption
