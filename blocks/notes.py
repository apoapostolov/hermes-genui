"""notes: a study note, set like a page of a book. A title, an opening paragraph, then a few numbered sections; a
section is a short piece of prose, and may carry one rule to remember and up to three figures (other blocks: a
drawing, a chart, a film of numbers ..., the section's `children`, checked by core/check.py as any block is). The web
side sets it in a book's type: a serif face, a large first letter, the rule in a quiet box, two columns where there
is room."""

import re

from .common import first_of, has_any_text, has_text, safe_text

# What the model is asked for. The web side draws a little more and cuts anything longer between words, so a long
# paragraph is never a reason to refuse a whole note (and make the model write it again).
TITLE_MAX, INTRO_MAX, BY_MAX = 80, 600, 40
SECTION_TITLE_MAX, TEXT_MAX, RULE_MAX = 70, 1200, 220
# A note is at least two sections (one is a paragraph, not a note) and at most eight.
SECTIONS_MIN, SECTIONS_MAX = 2, 8
# The most figures a section holds: more would leave more pictures than prose. (The web side's FIGURES_MAX.)
CHILDREN_MAX = 3
# The cover's picture is one of these (the web side's PICTURE_KINDS).
COVER_KINDS = ("image", "drawing")
# How a note may be printed. The reader changes it with a tap; these are the names the web side knows (looks.ts), and
# other words models and people use for them.
LOOKS = ("newspaper", "cloth", "cloth-green", "cloth-blue", "cloth-plum", "magazine", "plain")
LOOK_WORDS = {"news": "newspaper", "newsprint": "newspaper", "paper": "newspaper",
              "book": "cloth", "cloth-book": "cloth", "cloth-red": "cloth", "hardback": "cloth"}
# The look a new note starts in when nobody has picked one yet.
FIRST_LOOK = "newspaper"


def look_of(written: object) -> str | None:
    """A look by its name or another word for it, whatever its case; None for anything else.

    "newspaper" → "newspaper";  " Cloth book " → "cloth";  "cloth_green" → "cloth-green";  "sepia", 7 → None
    """
    if not isinstance(written, str):
        return None
    word = re.sub(r"[\s_]+", "-", written.strip().lower())
    return word if word in LOOKS else LOOK_WORDS.get(word)


def look_line(name: str) -> str | None:
    """What block_guide says when a look's name is asked for as if it were a block; None for any other name ("plain"
    and "book" too: neither says a note is meant).

    "newspaper" → 'newspaper is a look of notes: write {"type": "notes", "look": "newspaper", ...}.';  "rocket" → None
    """
    look = look_of(name)
    if look is None or look == "plain" or name.strip().lower() == "book":
        return None
    return f'{name} is a look of notes: write {{"type": "notes", "look": "{look}", ...}}.'


def with_looks(value: object, look: str) -> object:
    """A board's blocks with every note in them given a look: its own where it has one, else `look`. The blocks handed
    in are left as they are. A note stored without a look (one made before there were any) is drawn plain, so this is
    what makes a new note start in the reader's last look and leaves the old ones alone.

    [{"type": "notes", "title": "T"}], "cloth" → [{"type": "notes", "title": "T", "look": "cloth"}]
    [{"type": "notes", "look": "Magazine"}], "cloth" → [{"type": "notes", "look": "magazine"}]
    [{"type": "tabs", "tabs": [{"children": [a note]}]}] → the note in the tab gets it too
    """
    if isinstance(value, list):
        return [with_looks(item, look) for item in value]
    if not isinstance(value, dict):
        return value
    dressed = {name: with_looks(part, look) for name, part in value.items()}
    if dressed.get("type") == "notes":
        dressed["look"] = look_of(value.get("look")) or look
    return dressed


def _cover_problem(block: dict) -> str | None:
    """Why the cover can't be drawn, or None. `cover`, when given, is one picture block (checked as any block is by
    core/check.py); `by`, when given, is a short line.

    {"cover": {"type": "image", "url": "https://..."}} → None;  no cover → None
    {"cover": [{"type": "image"}]} or {"cover": {"type": "table"}} → "cover is one block: an image or a drawing"
    {"by": 7} → "by is a short line under the title";  {"by": ""} → None (left out, as the web side does)
    """
    cover = block.get("cover")
    if cover is not None and not (isinstance(cover, dict) and cover.get("type") in COVER_KINDS):
        return "cover is one block: an image or a drawing"
    for name in ("by", "author"):
        written = block.get(name)
        if written is not None and not isinstance(written, str):
            return "by is a short line under the title"
    return None


def _section_problem(section: object) -> str | None:
    """Why one section can't be drawn, or None: it needs a title and its text; a rule, when given, is a sentence;
    children, when given, is a list.

    {"title": "Facts", "text": "A fact is ..."} → None
    {"text": "no title"} → "a section needs a title";  {"title": "Facts"} → "a section needs text: its prose"
    {"title": "Facts", "text": "...", "rule": 7} → "rule is one sentence to remember"
    {"title": "Facts", "text": "...", "children": {"type": "flow"}} → "children is a list of 1-3 blocks: the figures"
    {"title": "Facts", "text": "...", "figure": {"type": "flow"}} → "a section's figure goes in children: ..."
    {"title": "Facts", "text": 7} → "a section needs text: its prose" (a number is no prose)
    """
    if not isinstance(section, dict) or not first_of(section, "title", "heading"):
        return "a section needs a title"
    if not has_any_text(section, "text", "body"):
        return "a section needs text: its prose"
    if "figure" in section or "blocks" in section:
        return "a section's figures go in children: a list of 1-3 blocks"
    if section.get("rule") is not None and not has_text(section.get("rule")):
        return "rule is one sentence to remember"
    if section.get("children") is not None and not isinstance(section.get("children"), list):
        return "children is a list of 1-3 blocks: the figures"
    return None


def check_notes(block: dict, path: str) -> list[tuple[str, str]]:
    """A title, and two to eight sections that can each be drawn (see _section_problem).

    {"title": "First principles", "sections": [two good sections]} → []
    no title → [("0", "notes needs a title")];  one section → [("0", "notes needs 2-8 sections")]
    sections[1] = {"title": "Facts"} → [("0.sections.1", "a section needs text: its prose")]
    """
    problems = []
    if not first_of(block, "title"):
        problems.append((path, "notes needs a title"))
    why_cover = _cover_problem(block)
    if why_cover:
        problems.append((path, why_cover))
    sections = block.get("sections")
    if not isinstance(sections, list) or not SECTIONS_MIN <= len(sections) <= SECTIONS_MAX:
        return problems + [(path, f"notes needs {SECTIONS_MIN}-{SECTIONS_MAX} sections")]
    for i, section in enumerate(sections):
        why = _section_problem(section)
        if why:
            problems.append((f"{path}.sections.{i}", why))
    return problems


def _prose(section: dict) -> str:
    """A section's prose for the text fallback, its paragraphs kept apart (a blank line between them).

    {"text": "One.\n\nTwo\nstill two."} → "One.\n\nTwo still two.";  {"body": "Only."} → "Only.";  {} → ""
    """
    written = section.get("text")
    if not has_text(written):
        written = section.get("body")
    if not has_text(written):
        return ""
    paragraphs = [safe_text(piece, TEXT_MAX) for piece in re.split(r"\n\s*\n", written[:TEXT_MAX])]
    return "\n\n".join(paragraph for paragraph in paragraphs if paragraph)


def text_notes(block: dict, pieces=None) -> str:
    """The note as Markdown, for apps that can't draw it: the title, the opening paragraph, then each section as a
    numbered bold line, its prose, and its rule as "Remember: ...". A section's figure follows as text when the
    caller hands in `pieces` (hooks/text_fallback.py's walk: a list of blocks → their text pieces).

    → "**First principles**\n\nMost people copy.\n\n**1. Copying**\nIt is fast.\nRemember: check the reasons."
    """
    parts = []
    title = first_of(block, "title", limit=TITLE_MAX)
    if title:
        parts.append(f"**{title}**")
    by = first_of(block, "by", "author", limit=BY_MAX)
    if by:
        parts.append(f"_{by}_")
    intro = first_of(block, "intro", "lead", limit=INTRO_MAX)
    if intro:
        parts.append(intro)
    sections = block.get("sections") if isinstance(block.get("sections"), list) else []
    number = 0
    for section in sections[:SECTIONS_MAX]:
        if not isinstance(section, dict):
            continue
        heading = first_of(section, "title", "heading", limit=SECTION_TITLE_MAX)
        if not heading:
            continue
        number += 1
        lines = [f"**{number}. {heading}**"]
        text = _prose(section)
        if text:
            lines.append(text)
        rule = safe_text(section.get("rule"), RULE_MAX)
        if rule:
            lines.append(f"Remember: {rule}")
        children = section.get("children")
        if isinstance(children, list) and pieces is not None:
            lines += pieces(children[:CHILDREN_MAX])
        parts.append("\n".join(lines))
    return "\n\n".join(parts)
