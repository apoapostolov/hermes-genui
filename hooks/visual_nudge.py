"""A short reminder added next to the user's message when it asks for something visual, in the Desktop app only.

Hermes's own Desktop guidance suggests HTML widgets (::preview) for anything rich or interactive. Right next to the
request, this reminder outweighs that general advice and keeps the answer in blocks.
"""

import re
import sys

from ..core import drawn, surface
from ..core.guide import GUIDE

# Surfaces that draw blocks: the Desktop app's local chat. Telegram, the CLI and the rest show tags as text.
DRAWING_PLATFORMS = frozenset({"local", "desktop"})

VISUAL = re.compile(
    r"\b(dashboard|visual\w*|chart|graph|plot|compare|comparison|vs\.?|versus|itinerary|plan|trip|timeline|"
    r"schedule|budget|breakdown|overview|report|interactive|rich|show me|photos?|pictures?|market|stocks?|"
    r"trend|progress|checklist|calculat\w*|emi|sip)\b",
    re.IGNORECASE,
)

# Asks for the story block: slides to swipe in the reply. "story" alone is not one (a bedtime story is words), and
# neither is a deck to take away as a file: Hermes has its own tools for a PowerPoint, a PDF or an HTML page.
STORY = re.compile(
    r"\b(slides?|slideshow|swipe\w*|recap|(as|in) a (short |visual )?story|visual story)\b", re.IGNORECASE)
# A deck asked for by name. The words need a verb of making near them, or a topic after them: "my presentation is on
# Monday" is news, and a deck of cards is not slides. A bare "ppt" is how many people say "slides"; a file is asked
# for as a .ppt, a pptx or a PowerPoint (AS_A_FILE).
DECK = re.compile(
    r"\b(make|create|build|prepare|design|draft|generate|give|need|want|put together|turn|do|write|show)\b"
    r"[^.?!\n]{0,80}\b(presentation|(pitch |sales |investor |slide )?deck|ppts?)\b(?! of cards)"
    r"|\b(presentation|(pitch|sales|investor|slide) deck|ppt) (on|about|for|explaining|covering)\b",
    re.IGNORECASE)
NOT_SLIDES = re.compile(
    r"\b(wood(en)?|garden|backyard|patio|pool|cards?|tarot|cassette|tape) decks?\b|\bdeck of cards\b|"
    r"\b(feedback|tips|advice|notes|speech|script|outfit) (on|for|about) (my|our|the) (presentation|deck|ppt)\b",
    re.IGNORECASE)
AS_A_FILE = re.compile(
    r"(\.ppt|\b(pptx|powerpoint|keynote|google slides|pdf|html|files?|download|export)\b)", re.IGNORECASE)


def asks_for_story(text: str) -> bool:
    """Whether a message asks for slides to swipe in the reply, and not for a file to take away.

    "Tell it as a story in slides: how solar pays for itself" → True;  "Recap my week" → True
    "Explain it in slides I can swipe" → True
    "Make a presentation on our Q3 results" → True;  "Prepare a ppt about the monsoon" → True
    "My presentation is on Monday" → False;  "Build a wooden deck" → False (NOT_SLIDES)
    "Write me a story about a dragon" → False (words);  "Make slides for Monday as a PowerPoint" → False (a file)
    """
    if AS_A_FILE.search(text):
        return False
    if STORY.search(text):
        return True
    return DECK.search(text) is not None and NOT_SLIDES.search(text) is None


# Asks for a picture the model draws itself: the drawing block. A request to draw a chart or a dashboard is not one
# (those are blocks of their own), and neither is a message that carries data: "draw the lengths: Mumbai 55k,
# Pune 28k, ..." wants bars drawn to scale by a chart, not a picture made by hand.
DRAWN = re.compile(
    r"\b(draw (me|us|a|an|the|how|what|why|your)|sketch (me|us|a|an|the|how|out)|illustrate|"
    r"an illustration|a drawing|svg|animated (picture|drawing|diagram|illustration|scene)|an animation)\b",
    re.IGNORECASE)
A_BLOCK_OF_ITS_OWN = re.compile(
    r"\b(charts?|graphs?|plots?|dashboards?|tables?|timelines?|checklists?|maps?|budgets?|calendars?)\b", re.IGNORECASE)
A_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
# From this many numbers on, a message is data to be charted.
DATA_FROM = 3


def asks_for_drawing(text: str) -> bool:
    """Whether a message asks for a picture drawn by the model, and not for a chart or another block by name, nor
    for its data to be shown.

    "Draw me a simple animated picture of the water cycle" → True;  "Sketch how a lever works" → True
    "Draw a chart of my expenses" → False (a chart);  "Explain the water cycle" → False (no picture asked for)
    "How much can I draw from my provident fund?" → False ("draw" alone is not an ask for a picture)
    "Rank the cities and draw the lengths: Mumbai 55k, Pune 28k, Kochi 16k" → False (data: a chart draws it)
    "Readings: Mon 21.4, Tue 22.1, Thu 23.8. Don't draw it as zero" → False ("draw it" is about the data)
    """
    if A_BLOCK_OF_ITS_OWN.search(text):
        return False
    if len(A_NUMBER.findall(text)) >= DATA_FROM:
        return False
    return DRAWN.search(text) is not None


# Asks for study notes set like a book: the notes block. Three ways to ask: by name ("study notes", "a study guide",
# "book notes", "notes as a newspaper"), by asking to be taught "like a book", or "write me notes on <a topic>".
# Notes of one's own life are not that (PERSONAL: "make notes on my call with Ravi"), nor are notes that already exist
# ("my study notes"), nor is a book in any other sense ("he reads me like a book").
NOTES_BY_NAME = re.compile(
    r"(?<!\bmy )(?<!\bour )(?<!\bthe )(?<!\bthese )(?<!\bthose )"
    r"\b(study notes?|study guide|revision notes?|book[- ](style )?notes?|"
    r"notes? (like|as|in the style of) (a )?(book|newspaper|magazine))\b",
    re.IGNORECASE)
TAUGHT_LIKE_A_BOOK = re.compile(
    r"\b(explain|teach|describe|walk me through)\b[^.?!\n]{0,120}"
    r"\blike a (page (of|from) a )?(text)?book\b",
    re.IGNORECASE)
NOTES_ON_A_TOPIC = re.compile(
    r"\b(write|make|give|prepare) (me |us )?(some |short |detailed |a set of )?notes (on|about)\b", re.IGNORECASE)
PERSONAL = re.compile(
    r"\b(my|our|meeting|call|appointment|interview|conversation|standup|yesterday|today|tomorrow)\b", re.IGNORECASE)


def asks_for_notes(text: str) -> bool:
    """Whether a message asks for study notes drawn in the reply, and not for a file or for a note to be kept.

    "Write me study notes on compound interest" → True;  "Explain photosynthesis like a page from a book" → True
    "Make notes on the French Revolution" → True;  "Show me some cool book notes as newspaper" → True
    "Make notes on my call with Ravi" → False (PERSONAL);  "Make notes for the meeting tomorrow" → False
    "Where are my study notes?" → False;  "He reads me like a book" → False;  "Explain photosynthesis" → False
    "Note that I'm away on Friday" → False;  "Add this to my notes" → False
    "Study notes on tax as a PDF" → False (a file)
    """
    if AS_A_FILE.search(text):
        return False
    if NOTES_BY_NAME.search(text) or TAUGHT_LIKE_A_BOOK.search(text):
        return True
    return NOTES_ON_A_TOPIC.search(text) is not None and PERSONAL.search(text) is None


# Asks to keep something on screen: putting it somewhere ("on the Today page", "to my sidebar"; "in my ticker" and
# "to the status bar" too, though there is no ticker: the recipe offers the Today page) or a persistence phrase.
# Checked before VISUAL, which would send "stocks" and "dashboard" to the blocks. The bare words aren't enough:
# "what's the ticker for Reliance", "a sidebar for this layout", "my SIM pin", "live NVDA price".
PLACE = r"(ticker|status ?bar|today page|sidebar)"
KEEP = re.compile(
    rf"\b(in|on|to|into|onto)\s+(my|the)\s+{PLACE}\b|\b(always show|keep (it |them )?on screen|keep an eye on)\b",
    re.IGNORECASE,
)

# Asks for a personal dashboard or assistant: the personal-assistant recipe sets it up. Checked first.
ASSISTANT = re.compile(
    r"\b(personal (dashboard|assistant)|be my assistant|watch my (mail|email|inbox|calendar))\b", re.IGNORECASE)

ASSISTANT_REMINDER = (
    "[Set this up with the personal-assistant recipe skill (skill_view(\"hermes-genui:personal-assistant\")): "
    "it asks where mail and calendar come from and creates the scheduled check. Don't draw a board for it.]"
)

KEEP_REMINDER = (
    "[Don't draw a new board for this. To keep something on the Today page, follow the today-page recipe skill: the "
    "dashboard tool puts it there and it refreshes without you (there is no status-bar ticker). To keep a dashboard "
    "you drew as a page in the sidebar, use board_page keep, as the dashboard recipe says.]"
)

REMINDER = (
    "[Draw this with the block tools (show_blocks, market_history, find_photos), following a recipe skill if one "
    "fits. Blocks are rich and interactive: buttons, photo tiles, checklists that save ticks, calculators with "
    "sliders, forms, sortable tables, flash cards, slides to swipe, fold-out sections, side-by-side columns. Do not "
    "write HTML or use ::preview widgets.]"
)

# Added after a reminder when the reader is on a phone app, where a board is a narrow page in the message.
PHONE_NOTE = (
    " [The reader is on a phone, 340 px wide: tables of 2-3 columns, a flow of at most 3 boxes on a slide, 2 tiles in "
    "a row, short labels. Write at most two sentences around the board.]"
)

# For a turn sent from the Hermes phone app while Conduit's plugin is installed too: its conduit_show card is a line of
# text in that app. Conduit's own rule asks for that card on every turn, so this goes with every turn as well.
NOT_CONDUIT_NOTE = (
    "[The reader is in the Hermes phone app, which can't show conduit_show cards. To draw something in this reply use "
    "show_blocks, market_history or find_photos instead.]"
)


def _conduit_installed() -> bool:
    """Whether Conduit's plugin is loaded in this Hermes."""
    return any(name.startswith("hermes_plugins.conduit_push") for name in list(sys.modules))


# With the menu guide (#42), the reminder also asks for the blocks' fields first.
MENU_REMINDER = REMINDER[:-1] + " Get each block's fields with block_guide first, then call show_blocks once.]"

# Added after the reminder when the message asks for a drawing: without it, "draw me how X works" is answered with a
# recipe's boxes and arrows and no picture.
DRAWING_REMINDER = (
    " [This asks for a picture drawn by you: make it with the drawing block (your own SVG, which may move). Other "
    "blocks may go around it, but a recipe's diagram does not replace it.]"
)


# Added when the message asks for slides: without it they are charts and icons in a row, and nothing plays.
STORY_REMINDER = (
    " [This asks for a presentation: make it with the story block, a title and 5-10 slides. For each slide pick the "
    "block that shows its point, and vary them: chart, kpis, table, timeline, flow, drawing, images, points. Numbers "
    "at four or more dates: a motion. Never a slide with only an icon.]"
)

# Added when the message asks for study notes: without it they come as a long chat message.
NOTES_REMINDER = (
    " [This asks for study notes: make them with the notes block (chapters of prose, a rule to remember, and in "
    "most chapters a figure that shows its point: a chart, a motion, a timeline, a drawing), not as chat text.]"
)


def _text_of(message: object) -> str:
    """The words of a user message: a plain string, or the text parts of a multimodal one.

    [{"type": "text", "text": "a dashboard"}, {"type": "image_url", ...}] → "a dashboard"
    """
    if isinstance(message, str):
        return message
    if isinstance(message, list):
        return " ".join(p.get("text", "") for p in message if isinstance(p, dict) and p.get("type") == "text")
    return ""


def _with_app_note(reminder: str | None) -> str | None:
    """The reminder (or none) with NOT_CONDUIT_NOTE, when it applies: sent from the Hermes phone app."""
    if not surface.phone_turn() or not _conduit_installed():
        return reminder
    return f"{reminder} {NOT_CONDUIT_NOTE}" if reminder else NOT_CONDUIT_NOTE


def visual_nudge(user_message: object = "", platform: str = "", **kwargs) -> str | None:
    """The reminder when a Desktop message asks for something visual, else None.

    ("make me a budget dashboard", "local") → REMINDER;  ("capital of Peru?", "local") → None;
    ("make me a dashboard", "telegram") → None;  ("put NVDA on my Today page", "local") → KEEP_REMINDER
    ("tell it as a story in slides", "local") → REMINDER + STORY_REMINDER (asks_for_story)
    ("draw me how a lever works", "local") → REMINDER + DRAWING_REMINDER (asks_for_drawing)
    ("write me study notes on tax", "local") → REMINDER + NOTES_REMINDER (asks_for_notes)
    "make a dashboard", "local", sent from a phone app → REMINDER + PHONE_NOTE
    "try again", "local", sent from the Hermes phone app, Conduit's plugin installed too → NOT_CONDUIT_NOTE
    """
    surface.note_platform(str(kwargs.get("session_id") or ""), platform)  # so tools know this session's surface
    surface.note_client(str(kwargs.get("session_id") or ""))  # so a later background result knows its reader
    drawn.forget(str(kwargs.get("session_id") or ""))  # a new message: last turn's boards are settled
    if platform not in DRAWING_PLATFORMS:
        return None
    text = _text_of(user_message)
    if ASSISTANT.search(text):
        return ASSISTANT_REMINDER
    if KEEP.search(text):
        return KEEP_REMINDER
    wants_drawing = asks_for_drawing(text)
    wants_notes = asks_for_notes(text)
    wants_story = asks_for_story(text)
    if not VISUAL.search(text) and not wants_story and not wants_drawing and not wants_notes:
        return _with_app_note(None)
    reminder = REMINDER
    if GUIDE == "menu":
        reminder = MENU_REMINDER
    if wants_story:
        reminder += STORY_REMINDER
    if wants_drawing:
        reminder += DRAWING_REMINDER
    if wants_notes:
        reminder += NOTES_REMINDER
    if surface.phone_reader(str(kwargs.get("session_id") or "")):
        reminder += PHONE_NOTE
    return _with_app_note(reminder)
