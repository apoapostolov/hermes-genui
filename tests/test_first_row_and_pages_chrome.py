# Real Chrome, the real board (BlockTag) and the whole stylesheet: what a reader could not reach or see in full.
#
# - An item's ⓘ in the board's top-right corner is not under the board's Expand and Export buttons, at any width.
# - In a book, a timeline longer than a page runs on to the next one, and a day's name stays with its first stop.
# - In a book, four headline numbers stand two and two.
# - On a phone's slide, seven flash cards fit.
import json

import pytest
import test_export_chrome as page

SRC = page.SRC
FIRST = [SRC / "styles" / "tokens.css", SRC / "styles" / "shared.css"]
ALL_CSS = FIRST + sorted(p for p in SRC.rglob("*.css") if p not in FIRST)

INFO = [{"type": "text", "text": "Measured at rest."}]
TILES = [{"label": label, "value": value, "info": INFO}
         for label, value in (("Steps", 8420), ("Sleep", 7.2), ("Water", 2.1), ("Heart rate", 64))]
TABLE = {"type": "table", "columns": ["Day", "Steps"], "rows": [["Mon", "8,420"]]}


@pytest.fixture(scope="module")
def driver() -> str:
    return page.bundle()


@pytest.fixture
def draw(monkeypatch, driver):
    """draw(blocks) → the open page, with every stylesheet the plugin ships."""
    monkeypatch.setattr(page, "CSS", ALL_CSS)
    return lambda blocks, **size: page.chrome_export_page(
        {"version": 1, "blocks": blocks}, driver, minimum_exports=0, chart_required=False, **size)


def at_width(cdp, width: int) -> None:
    """Gives the board a width, and waits until it has been measured again."""
    cdp.js(f"""(document.getElementById('app').style.width = '{width}px', window.__drawn = false,
      requestAnimationFrame(() => setTimeout(() => {{ window.__drawn = true }}, 80)), true)""")
    page.wait_js(cdp, "window.__drawn === true")


MARKS = """JSON.stringify([...document.querySelectorAll('.hb-blocks .hb-info-mark')].map(m => {
  const r = m.getBoundingClientRect(), t = m.closest('.hb-tag').getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {free: m.contains(hit), end: Math.round(t.right - r.right), moved: m.parentElement.style.length > 0};
}))"""


class TestItemMarksKeepClearOfTheBoardsButtons:
    @pytest.mark.parametrize("count", [3, 4])
    def test_every_tiles_mark_takes_its_own_tap(self, draw, count):
        with draw([{"type": "kpis", "items": TILES[:count]}, TABLE], width=1000) as (cdp, _):
            page.wait_js(cdp, f"document.querySelectorAll('.hb-info-mark').length === {count}")
            for width in (330, 360, 420, 500, 560, 624, 660, 832, 900):
                at_width(cdp, width)
                marks = json.loads(cdp.js(MARKS))
                assert all(m["free"] for m in marks), (width, marks)

    def test_only_the_mark_in_the_corner_moves_and_it_moves_back(self, draw):
        with draw([{"type": "kpis", "items": TILES}, TABLE], width=1000) as (cdp, _):
            page.wait_js(cdp, "document.querySelectorAll('.hb-info-mark').length === 4")
            at_width(cdp, 560)
            marks = json.loads(cdp.js(MARKS))
            assert [m["moved"] for m in marks] == [False, False, False, True]
            assert marks[-1]["end"] == 42
            at_width(cdp, 960)  # the tiles stop short of the board's edge: nothing to keep clear of
            assert not any(m["moved"] for m in json.loads(cdp.js(MARKS)))

    @pytest.mark.parametrize("block", [
        {"type": "cards", "columns": 1, "items": [{"title": "Mission Control and all that goes with it", "id": "m",
                                                   "status": "active", "info": INFO}]},
        {"type": "list", "items": [{"title": "Third Wave", "value": "4.5", "info": INFO}, {"title": "Dyu"}]},
        {"type": "list", "items": [{"title": "Third Wave", "value": "4.5", "run": "Tell me", "info": INFO},
                                   {"title": "Dyu"}]},
        {"type": "tasks", "items": [{"title": "Fix the roof leak", "due": "Fri", "status": "doing", "info": INFO}]},
        {"type": "checklist", "items": [{"text": "Take the ID card", "info": INFO}, "Jacket"]},
        {"type": "tiles", "items": [{"title": "Arashiyama", "icon": "leaf", "ask": "Add it", "info": INFO},
                                    {"title": "Gion", "icon": "moon", "ask": "Add it", "info": INFO}]},
    ], ids=["cards", "list", "list-run", "tasks", "checklist", "tiles"])
    def test_other_items_make_room_for_their_mark(self, draw, block):
        with draw([block, TABLE], width=1000) as (cdp, _):
            page.wait_js(cdp, "document.querySelectorAll('.hb-info-mark').length >= 1")
            for width in (340, 500, 640):
                at_width(cdp, width)
                marks = json.loads(cdp.js(MARKS))
                assert all(m["free"] and m["end"] >= 42 or m["end"] > 60 for m in marks), (width, marks)
                over = cdp.js("""(() => {
                  const box = e => e.getBoundingClientRect();
                  const mark = document.querySelector('.hb-info-mark'), m = box(mark);
                  return [...mark.parentElement.children].filter(e => e !== mark && box(e).width
                    && box(e).left < m.right - 1 && box(e).right > m.left + 1
                    && box(e).top < m.bottom && box(e).bottom > m.top).map(e => e.className).join()
                    + (mark.parentElement.scrollWidth > mark.parentElement.clientWidth + 1 ? ' too wide' : '');
                })()""")
                assert block["type"] == "tiles" or over == "", (width, over)
                at_width(cdp, width)  # measured again, it stays where it is
                assert json.loads(cdp.js(MARKS)) == marks

    def test_nothing_moves_in_the_expanded_board(self, draw):
        with draw([{"type": "kpis", "items": TILES}, TABLE], width=1000) as (cdp, _):
            page.wait_js(cdp, "document.querySelectorAll('.hb-info-mark').length === 4")
            at_width(cdp, 560)
            assert json.loads(cdp.js(MARKS))[-1]["moved"]
            cdp.js("document.querySelector('.hb-expand').click(), 1")
            page.wait_js(cdp, "!!document.querySelector('.hb-board-overlay .hb-info-mark')")
            page.wait_js(cdp, "[...document.querySelectorAll('.hb-kpi-info')].every(e => e.style.length === 0)")

    def test_a_row_further_down_keeps_its_corners(self, draw):
        with draw([TABLE, {"type": "kpis", "items": TILES}], width=1000) as (cdp, _):
            page.wait_js(cdp, "document.querySelectorAll('.hb-info-mark').length === 4")
            at_width(cdp, 560)
            assert not any(m["moved"] for m in json.loads(cdp.js(MARKS)))


def book(*figures: dict) -> list[dict]:
    return [{"type": "notes", "title": "A night at sea", "look": "newspaper", "intro": "One night, hour by hour.",
             "sections": [{"title": "The night", "text": "It was calm.", "children": list(figures)},
                          {"title": "The morning", "text": "It was over."}]}]


STOPS = [{"time": f"{h}:00", "title": f"Stop {h}", "note": "What happened in this hour, told in a line or two."}
         for h in range(1, 8)]
LONG = {"type": "timeline", "title": "Hour by hour",
        "groups": [{"label": day, "items": STOPS} for day in ("Sunday", "Monday", "Tuesday")]}


class TestBookPages:
    @pytest.mark.parametrize("width", [366, 560, 900])
    def test_a_long_timeline_runs_on_from_page_to_page(self, draw, width):
        with draw(book(LONG), width=1000) as (cdp, _):
            at_width(cdp, width)
            page.wait_js(cdp, "document.querySelectorAll('.hb-stop').length === 21")
            seen = json.loads(cdp.js("""(() => {
              const book = document.querySelector('.hb-notes-book').getBoundingClientRect();
              const all = q => [...document.querySelectorAll(q)];
              const box = e => {
                const r = e.getBoundingClientRect();
                return [Math.round(r.left), r.top - book.top, r.bottom - book.top];
              };
              return JSON.stringify({height: book.height, stops: all('.hb-stop').map(box),
                pieces: all('.hb-stop').map(e => e.getClientRects().length),
                days: all('.hb-timeline-group').map(g => ['.hb-chip', '.hb-stop'].map(q => box(g.querySelector(q))))});
            })()"""))
            assert all(top >= 0 and bottom <= seen["height"] for _, top, bottom in seen["stops"])
            assert len({left for left, _, _ in seen["stops"]}) > 1  # more than one page
            assert set(seen["pieces"]) == {1}  # no stop is cut in two
            for day, stop in seen["days"]:
                assert day[1] < stop[1] and abs(day[0] - stop[0]) < 5, (day, stop)  # above it, on the same page

    @pytest.mark.parametrize("look", ["newspaper", "cloth", "magazine", "plain"])
    @pytest.mark.parametrize("width", [366, 560, 900])
    def test_four_headline_numbers_stand_two_and_two(self, draw, width, look):
        four = {"type": "kpis", "items": [{"label": t["label"], "value": t["value"]} for t in TILES]}
        blocks = book(four)
        blocks[0]["look"] = look
        with draw(blocks, width=1000) as (cdp, _):
            at_width(cdp, width)
            tops = json.loads(cdp.js("JSON.stringify([...document.querySelectorAll('.hb-notes-figure .hb-kpi')]"
                                     ".map(e => Math.round(e.getBoundingClientRect().top)))"))
            assert tops[0] == tops[1] < tops[2] == tops[3]


class TestFlashCardsOnAPhonesSlide:
    def test_seven_cards_fit_the_slide(self, draw):
        cards = [{"front": f"What is question {n}?", "back": "A short answer in one plain sentence."} for n in range(7)]
        deck = {"type": "story", "title": "Revision", "slides": [
            {"title": "Quick revision", "text": "Tap a card to check.", "children": [{"type": "flip", "cards": cards}]},
            {"title": "The end", "text": "Well done."}]}
        with draw([deck], width=500, height=844) as (cdp, _):
            at_width(cdp, 390)
            cdp.js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Present').click(), 1")
            page.wait_js(cdp, "!!document.querySelector('.hb-story-show .hb-flip-card')")
            cdp.js("document.querySelector('.hb-story-show').style.width = '390px'")
            page.wait_js(cdp, "!!document.querySelector('.hb-story-show [data-shape=tall]')")
            tall, room = json.loads(cdp.js("""(() => {
              const b = document.querySelector('.hb-story-show .hb-flip-card').closest('.hb-story-body');
              return JSON.stringify([b.scrollHeight, b.clientHeight]); })()"""))
            assert tall <= room + 1

    def test_a_long_word_is_not_cut_off(self, draw):
        word = "Pneumonoultramicroscopicsilicovolcanoconiosis"
        cards = [{"front": word, "back": f"**{word}** is one word."}] * 2
        deck = {"type": "story", "title": "Words", "slides": [
            {"title": "Long words", "children": [{"type": "flip", "cards": cards}]},
            {"title": "The end", "text": "Done."}]}
        with draw([deck], width=500, height=844) as (cdp, _):
            at_width(cdp, 340)
            page.wait_js(cdp, "document.querySelectorAll('.hb-flip-face').length === 4")
            assert cdp.js("[...document.querySelectorAll('.hb-flip-face')]"
                          ".every(e => e.scrollWidth <= e.clientWidth + 1)")
