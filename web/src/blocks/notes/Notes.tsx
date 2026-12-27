// Notes: a study note set like a book. The first page is the cover: the title, with a picture and a line under it
// when the note has them. The next is the opening page: the title again, an opening paragraph that begins with a
// large first letter, and the contents. Then the sections, each a chapter that starts on a page of its own: numbered
// prose that may end in a rule to remember (a quiet box) and may hold up to three figures, other blocks. A figure to
// look at for a while (a photo, a film of numbers) gets a whole page after its chapter's text, as a plate; any other
// sits between the paragraphs.
// A turned page makes a small rustle (lib/paperSound.ts). The text flows from page to
// page by itself (CSS columns of a fixed height, notes.css). A page turns as a book's does: its corner lifts and
// the paper folds over, following the finger that swipes it, or by itself for the arrows under it, the arrow keys
// and the contents. A page is one column in a narrow card and two where there is room, as an open book. The type is
// the reader's own serif face; everything else wears the board's tones, unless the note has a look (looks.ts): then it
// is printed as a newspaper, a cloth book or a magazine, on paper of its own. The reader changes the look with the
// button under the page, and the note keeps it: in the board's saved state, or wherever the host keeps it (keptLook).
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { useStoredValue } from "../../core/blockState";
import type { DrawChildren } from "../../core/types";
import { usesArrowKeys } from "../../lib/keys";
import { lessMotion } from "../../lib/motion";
import { fingerLifted, pageRustle } from "../../lib/paperSound";
import { afterParagraph, dragProgress, dragReach, fingerWay, landing, paced, pageOfOffset, restingPage, turnsOver } from "./book";
import { LookPicker } from "./LookPicker";
import { familyOf, halvesOf, LEAD_MAX, lookOf, piecesOf, titleSize, type Look } from "./looks";
import { Prose } from "./Prose";
import type { Block } from "../../registry";
import { BookPage } from "../video/place";
import type { NotesBlock, NotesSection } from "./read";
import { pageSizeOf, startTurn, type Turn } from "./turn";

/** How long a page takes to turn by itself, and to fall back when a swipe lets go of it early. */
const TURN_MS = 760, FALL_BACK_MS = 260;
/** Wheel pushes closer together than this are one push (a trackpad keeps sending them as it coasts). */
const ONE_PUSH_MS = 180;

/** How far a part of the text is from the left edge of the first page: where its first piece starts, or where its
 *  last piece does (a section that runs over three pages has three pieces). */
function offsetIn(book: HTMLElement, part: Element, piece: "first" | "last"): number | null {
  const pieces = part.getClientRects();
  if (!pieces.length) return null;
  let rect = pieces[0];
  if (piece === "last") rect = pieces[pieces.length - 1];
  return rect.left - book.getBoundingClientRect().left + book.scrollLeft;
}

/** How many pages the text takes: the page its last section ends on, counted from 1. A book that is not laid out
 *  (no width yet, or drawn where nothing is measured) has one page. */
function pagesOf(book: HTMLElement): number {
  const sections = book.querySelectorAll(".hb-notes-section");
  const last = sections[sections.length - 1];
  if (!last) return 1;
  const end = offsetIn(book, last, "last");
  if (end === null) return 1;
  return pageOfOffset(end, pageSizeOf(book).width) + 1;
}

/** The column each chapter starts in, from 0 (a page is one column in a narrow card, two in a wide one); none where
 *  nothing is laid out.  chapters on pages 3 and 5 of a phone → [2, 4] */
function columnsOfChapters(book: HTMLElement): number[] {
  const wide = pageSizeOf(book).width / (isSpread(book) ? 2 : 1);
  if (!(wide > 0)) return [];
  const columns: number[] = [];
  book.querySelectorAll(".hb-notes-heading").forEach((heading) => {
    const start = offsetIn(book, heading, "first");
    if (start !== null) columns.push(Math.floor(start / wide));
  });
  return columns;
}

/** Whether a touch or a key belongs to something inside the book that moves sideways by itself, so the page must
 *  stay where it is: a wide table in its own scroll box, or a slider (a film's).
 *    a swipe that starts on a table wider than the page → true (the table scrolls)
 *    a swipe that starts on a film's slider → true (the slider moves)
 *    a swipe that starts on a paragraph, or on a table that fits → false (the page turns) */
function movesSideways(from: Element | null, book: HTMLElement): boolean {
  if (from?.closest("input, select, textarea, video")) return true;
  let el = from;
  while (el && el !== book) {
    const scrolls = /(auto|scroll)/.test(getComputedStyle(el).overflowX);
    if (scrolls && el.scrollWidth > el.clientWidth + 1) return true;
    el = el.parentElement;
  }
  return false;
}

/** Whether the card shows two pages at once, as an open book (notes.css says so where there is room).
 *    a card 944px wide (two columns) → true;  a phone's card, 354px wide (one column) → false */
function isSpread(book: HTMLElement): boolean {
  return getComputedStyle(book).getPropertyValue("--hb-notes-columns").trim() === "2";
}

/** A turn under way: its leaves, the pages it goes between, how far it is, and the frame that moves it. */
type Turning = { turn: Turn; from: number; to: number; progress: number; heading: 0 | 1; frame: number };
/** A finger on the book: where it came down, and the turn it is dragging once it has chosen to go sideways. */
type Finger = { id: number; x: number; y: number; forward: boolean; dragging: boolean; reach: number; dragged: number };

/** For a host that keeps its readers' choices itself: the look picked for this note (null: none yet), and where a new
 *  pick goes. Without them the choice is kept with the board (core/blockState.ts). */
type HostLook = { keptLook?: Look | null; onLook?: (look: Look) => void };
/** For a host that remembers where its readers were: the page the note opens on (from 0), and each page the reader
 *  comes to rest on. Without them a note opens on its cover. */
type HostPage = { startPage?: number; onPage?: (page: number) => void };

export function Notes({ title, intro, by, cover, look: written, sections, draw, keptLook, onLook, startPage, onPage }: NotesBlock & HostLook & HostPage & { draw: DrawChildren }) {
  const [picked, setPicked] = useStoredValue<Look | null>({
    door: "identity",
    field: ".look",
    initial: () => null,
    revive: (saved) => lookOf(saved) ?? null,
    stored: (value) => value,
  });
  const look: Look = keptLook ?? picked ?? written ?? "plain";
  const family = familyOf(look);
  // The cover's extras (a newspaper's opening paragraph, a magazine's chapters) are left off a cover too full for them.
  const [crowded, setCrowded] = useState(false);
  const leadInFront = family === "newspaper" && !cover && !crowded && intro !== undefined && intro.length <= LEAD_MAX;
  const tilesInFront = family === "magazine" && !cover && !crowded;
  const front = useRef<HTMLDivElement | null>(null);
  // The column each chapter starts in, counted from 0, for a look that colours the top of that page (Edges).
  const [starts, setStarts] = useState<number[]>([]);
  /** The chapter being read when the look was changed: the book opens on it again, on whatever page it is now. */
  const reading = useRef<number | null>(null);
  const book = useRef<HTMLDivElement | null>(null);
  const leaves = useRef<HTMLDivElement | null>(null);
  const [pages, setPages] = useState(1);
  const [at, setAt] = useState(0);
  const turning = useRef<Turning | null>(null);
  const finger = useRef<Finger | null>(null);
  // The page shown: never past the last one, when the text has just become shorter.
  const shown = Math.min(at, pages - 1);
  // The same two facts for the handlers below, true the moment they change (state is only true a drawing later:
  // two quick presses of an arrow key must turn two pages, not the same page twice).
  const now = useRef({ shown, pages });

  /** The page the note was asked to open on, until the reader turns one. It is held on to because the note may first be
   *  laid out shorter than it will be (its typeface, a picture or its look is still on the way):
   *    asked for page 9 while there are 7 → page 7 for now, and page 9 once there are 11 */
  const wanted = useRef<number | null>(startPage ?? null);

  /** The book has come to rest on a page: remembered at once, and drawn (the count, data-at). */
  function restOn(page: number) {
    now.current.shown = page;
    setAt(page);
    // A video playing on the page left stops (BookPage); its Stop button had the keys, and the book takes them.
    const playing = document.activeElement?.closest('.hb-video[data-playing="true"]');
    if (playing && book.current?.contains(playing)) book.current.focus({ preventScroll: true });
    if (wanted.current === null) onPage?.(page);
  }

  /** Puts the real book on a page. */
  function place(page: number) {
    const el = book.current;
    if (el) el.scrollLeft = page * pageSizeOf(el).width;
  }

  // The pages are counted again whenever the text can have moved: the card changes width, or a part changes size
  // (a figure's picture arrives, a chart draws). The book is put back on its page, whose place has moved too.
  useLayoutEffect(() => {
    const el = book.current;
    if (!el) return;
    const count = () => {
      const page1 = front.current;
      if (page1 && !crowded && page1.scrollHeight > page1.clientHeight + 1) {
        reading.current = sectionShown();
        setCrowded(true);
      }
      const found = columnsOfChapters(el);
      setStarts((before) => (before.join() === found.join() ? before : found));
      const counted = pagesOf(el);
      now.current.pages = counted;
      setPages(counted);
      if (turning.current) return;
      // A text that became shorter may have lost the page the book was on: it rests on the last one.
      const page = Math.min(wanted.current ?? now.current.shown, counted - 1);
      if (page !== now.current.shown) restOn(page);
      place(page);
    };
    if (reading.current !== null) {
      const page = pageOfSection(reading.current);
      reading.current = null;
      if (page !== null && page !== now.current.shown) restOn(page);
    }
    count();
    setAt(now.current.shown);
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(count);
    watcher.observe(el);
    el.querySelectorAll(".hb-notes-front, .hb-notes-cover, .hb-notes-section").forEach((part) => watcher.observe(part));
    return () => watcher.disconnect();
  }, [sections.length, look, crowded]);

  /** Ends the turn under way where it was heading: on its new page, or back on the one it left. */
  function settle() {
    const under = turning.current;
    if (!under) return;
    cancelAnimationFrame(under.frame);
    under.turn.end();
    turning.current = null;
    if (under.heading === 1) {
      // The text may have become shorter while the page turned: never past its last page.
      const to = Math.min(under.to, now.current.pages - 1);
      place(to);
      restOn(to);
    } else {
      place(under.from);
    }
  }

  /** Makes the leaves of a turn and puts the page that lies underneath in place. Only one turn at a time: call
   *  settle() first. */
  function begin(from: number, to: number): Turning | null {
    const el = book.current;
    const holder = leaves.current;
    if (!el || !holder || turning.current) return null;
    // The later of the two pages lies underneath; the earlier one folds away from it, or back onto it.
    place(Math.max(from, to));
    const turn = startTurn(el, holder, from, to, isSpread(el));
    const under: Turning = { turn, from, to, progress: 0, heading: 1, frame: 0 };
    turning.current = under;
    return under;
  }

  /** Moves a turn by itself from where it is to its end (heading 1) or back to its start (heading 0), at a pace:
   *  `paced` for a turn from rest, `landing` for one a finger has just let go of. */
  function run(under: Turning, heading: 0 | 1, lasts: number, pace: (share: number) => number) {
    under.heading = heading;
    const started = performance.now();
    const first = under.progress;
    const step = (time: number) => {
      // Another turn has taken this one's place: its frames stop here.
      if (turning.current !== under) return;
      const share = Math.min(1, (time - started) / lasts);
      under.progress = first + (heading - first) * pace(share);
      under.turn.set(under.progress);
      if (share >= 1) settle();
      else under.frame = requestAnimationFrame(step);
    };
    under.frame = requestAnimationFrame(step);
  }

  /** Turns to a page: at once where nothing should move or nothing is laid out, else as a page turns. */
  function go(page: number) {
    settle();
    const to = Math.max(0, Math.min(now.current.pages - 1, page));
    const from = now.current.shown;
    if (to === from) return;
    wanted.current = null;
    const el = book.current;
    pageRustle();
    if (lessMotion() || !el || pageSizeOf(el).width === 0) {
      place(to);
      restOn(to);
      return;
    }
    const under = begin(from, to);
    if (under) run(under, 1, TURN_MS, paced);
  }

  /** The page a section starts on, or null where nothing is laid out. */
  function pageOfSection(index: number): number | null {
    const el = book.current;
    const heading = el?.querySelectorAll(".hb-notes-heading")[index];
    if (!el || !heading) return null;
    const start = offsetIn(el, heading, "first");
    if (start === null) return null;
    return pageOfOffset(start, pageSizeOf(el).width);
  }

  /** The section the page shown belongs to, or null on the pages before the first one: where the first chapter starts
   *  on page 2 and the second on page 4, page 3 → the first. */
  function sectionShown(): number | null {
    let found: number | null = null;
    sections.forEach((_, i) => {
      const start = pageOfSection(i);
      if (start !== null && start <= now.current.shown) found = i;
    });
    return found;
  }

  /** Prints the note in another look. The page turning now lands first; the reader stays in the chapter they are in. */
  function changeLook(next: Look) {
    settle();
    wanted.current = null;
    reading.current = sectionShown();
    setCrowded(false);
    if (onLook) onLook(next);
    else setPicked(next);
  }

  /** The contents: a tap on an entry turns to the page its section starts on. */
  function openSection(index: number) {
    const el = book.current;
    const page = pageOfSection(index);
    if (!el || page === null) return;
    go(page);
    // The entry tapped is on the cover, now out of sight: the book itself takes the keys from here (a Tab from the
    // cover would pull the book back to it).
    el.focus({ preventScroll: true });
  }

  /** One page on (1) or back (-1) from where the book is, or is about to be. */
  function step(by: 1 | -1) {
    settle();
    go(now.current.shown + by);
  }

  // The book moved without a turn: the Tab key went to something on another page. It rests on that page.
  function moved() {
    const el = book.current;
    if (!el || turning.current) return;
    const width = pageSizeOf(el).width;
    const page = restingPage(el.scrollLeft, width, now.current.pages);
    // A browser keeps whole pixels of scroll, so "on its page" is within one of them.
    if (Math.abs(el.scrollLeft - page * width) > 1) place(page);
    if (page !== now.current.shown) {
      wanted.current = null;
      restOn(page);
    }
  }

  function onKey(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented) return;
    const target = event.target as Element;
    if (usesArrowKeys(target)) return;
    if (book.current && movesSideways(target, book.current)) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") step(1);
    else if (event.key === "ArrowLeft" || event.key === "PageUp") step(-1);
    else return;
    event.preventDefault();
  }

  // A finger: once it has chosen to go sideways, the page follows it; let go, the page turns over or falls back.
  // One finger only: a second one (a pinch) changes nothing.
  function fingerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" || !event.isPrimary || !book.current) return;
    if (movesSideways(event.target as Element, book.current)) return;
    finger.current = { id: event.pointerId, x: event.clientX, y: event.clientY, forward: true, dragging: false, reach: 0, dragged: 0 };
  }

  /** The finger has chosen to go sideways: begins the turn it will drag. False when there is none to begin (no
   *  page that way: the cover has none before it, the last page none after; or nothing should move). */
  function beginDrag(touch: Finger): boolean {
    if (lessMotion()) return false;
    // A page still turning by itself lands first; the finger takes the next one.
    settle();
    let to = now.current.shown - 1;
    if (touch.forward) to = now.current.shown + 1;
    if (to < 0 || to > now.current.pages - 1) return false;
    wanted.current = null;
    const under = begin(now.current.shown, to);
    if (!under) return false;
    // Until the finger lets go, a turn that is cut short (the card is taken away, a key is pressed) falls back.
    under.heading = 0;
    const el = book.current;
    if (el) touch.reach = dragReach(isSpread(el), touch.forward, pageSizeOf(el).width);
    return true;
  }

  function fingerMove(event: PointerEvent<HTMLDivElement>) {
    const touch = finger.current;
    const el = book.current;
    if (!touch || !el || touch.id !== event.pointerId) return;
    const across = event.clientX - touch.x;
    if (!touch.dragging) {
      const way = fingerWay(across, event.clientY - touch.y);
      if (way === "undecided") return;
      touch.forward = across < 0;
      // Up or down: the chat scrolls, and the book lets go.
      if (way === "updown" || !beginDrag(touch)) {
        finger.current = null;
        return;
      }
      touch.dragging = true;
      // The finger stays the book's while it drags, wherever it wanders. A browser that will not have it is no loss.
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        /* the drag goes on while the finger is over the book */
      }
    }
    const under = turning.current;
    if (!under) return;
    touch.dragged = across;
    if (touch.forward) touch.dragged = -across;
    under.progress = dragProgress(touch.dragged, touch.reach);
    under.turn.set(under.progress);
  }

  function fingerUp(event: PointerEvent<HTMLDivElement>) {
    const touch = finger.current;
    if (!touch || touch.id !== event.pointerId) return;
    finger.current = null;
    const under = turning.current;
    if (!touch.dragging || !under) return;
    const over = event.type === "pointerup" && turnsOver(touch.dragged);
    if (over) {
      pageRustle();
      run(under, 1, TURN_MS * (1 - under.progress) * 0.8 + 120, landing);
    } else {
      run(under, 0, FALL_BACK_MS, landing);
    }
  }

  // A sideways push of a wheel or a trackpad turns one page. It is listened for by hand: React's own wheel
  // listener may not stop the browser from going back a page in its history.
  useEffect(() => {
    const el = book.current;
    if (!el) return;
    let lastPush = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;   // up and down: the chat scrolls
      if (movesSideways(event.target as Element, el)) return;
      event.preventDefault();
      // One push of a trackpad is a stream of events a few ms apart: the first turns the page, the rest are its tail.
      //   an event 16 ms after the last → the same push;  one 400 ms after → a new push
      const newPush = event.timeStamp - lastPush > ONE_PUSH_MS;
      lastPush = event.timeStamp;
      if (!newPush) return;
      if (event.deltaX > 0) step(1);
      else step(-1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Taken away mid-turn: the frame stops and the leaves go.
  useEffect(() => () => {
    const under = turning.current;
    if (!under) return;
    cancelAnimationFrame(under.frame);
    under.turn.end();
    turning.current = null;
  }, []);

  return (
    <article className="hb-card hb-notes" data-at={shown} data-look={look} data-paper={family === "plain" ? undefined : family}
      style={{ "--hb-notes-head": titleSize(title, look) } as CSSProperties} onKeyDown={onKey}>
      <div className="hb-notes-book" ref={book} tabIndex={0} role="group" aria-label={title} onScroll={moved}
        onPointerDown={fingerDown} onPointerMove={fingerMove} onPointerUp={fingerUp} onPointerCancel={fingerUp} onTouchEnd={fingerLifted}>
        <Edges family={family} chapters={sections.length} starts={starts} tiles={tilesInFront} />
        <div className="hb-notes-flow">
          {/* The cover: a page to itself. Its title is said once to a screen reader, by the opening page's heading. */}
          <div className="hb-notes-front" ref={front}>
            {cover && <div className="hb-notes-front-picture">{draw([cover])}</div>}
            <p className="hb-notes-front-title" aria-hidden="true">{title}</p>
            <span className="hb-notes-front-line" data-chapters={`${sections.length} chapters`} aria-hidden="true" />
            {by && <p className="hb-notes-front-by"><Pieces by={by} /></p>}
            {leadInFront && <p className="hb-notes-lead"><Prose text={intro} /></p>}
            {tilesInFront && (
              <div className="hb-notes-tiles">
                {sections.map((section, i) => (
                  <button key={i} type="button" className="hb-notes-tile" data-number={i + 1} onClick={() => openSection(i)}>
                    <span>{halvesOf(section.title).at(-1)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <header className="hb-notes-cover">
            <h2 className="hb-notes-title">{title}</h2>
            {intro && !leadInFront && <p className="hb-notes-intro"><Prose text={intro} /></p>}
            <ol className="hb-notes-contents">
              {sections.map((section, i) => (
                <li key={i}>
                  <button type="button" className="hb-notes-entry" onClick={() => openSection(i)}>
                    <span className="hb-notes-number" aria-hidden="true">{i + 1}</span>
                    <span><Halves title={section.title} /></span>
                  </button>
                </li>
              ))}
            </ol>
          </header>
          <BookPage.Provider value={shown}>
            {sections.map((section, i) => <Section key={i} section={section} number={i + 1} draw={draw} />)}
          </BookPage.Provider>
        </div>
        {/* Room for every page: the flowing text alone does not stretch the book to the end of its last one. */}
        <div className="hb-notes-room" style={{ width: `${pages * 100}%` }} aria-hidden="true" />
      </div>
      {/* A turning page (turn.ts): still copies of pages, over the book, for the length of a turn. */}
      <div className="hb-notes-leaves" ref={leaves} aria-hidden="true" inert />
      {/* Said to a screen reader when the page changes; the count beside the arrows is for the eye. */}
      <span className="hb-notes-live" aria-live="polite">Page {shown + 1}</span>
      <div className="hb-notes-nav">
        <span className="hb-notes-count" aria-hidden="true">{shown + 1} of {pages}</span>
        <LookPicker look={look} pick={changeLook} />
        <button type="button" className="hb-notes-arrow" aria-label="Previous page" disabled={shown === 0} onClick={() => step(-1)}>
          <Chevron back />
        </button>
        <button type="button" className="hb-notes-arrow" aria-label="Next page" disabled={shown === pages - 1} onClick={() => step(1)}>
          <Chevron />
        </button>
      </div>
    </article>
  );
}

/** The colours that run to the edge of a page, on a layer behind the text: a cloth cover, the foot of a magazine's
 *  tiles and the head of each chapter's band. The text is one long column cut into pages, and Safari cuts whatever is
 *  painted outside a page's own text area and lays it on the page before or after, so none of this can hang off the
 *  text itself. `starts`: the column each chapter starts in, from 0. */
function Edges({ family, chapters, starts, tiles }: { family: string; chapters: number; starts: number[]; tiles: boolean }) {
  if (family === "cloth") return <div className="hb-notes-edge hb-notes-edge-cover" aria-hidden="true" />;
  if (family !== "magazine") return null;
  // The last row of tiles: two of them, or one across when the chapters are odd in number.
  const right = bandOf(chapters);
  const left = chapters % 2 === 0 ? bandOf(chapters - 1) : right;
  return (
    <>
      {tiles && <div className="hb-notes-edge hb-notes-edge-foot" aria-hidden="true" style={{ background: `linear-gradient(to right, ${left} 50%, ${right} 50%)` }} />}
      {starts.map((column, i) => (
        <div key={i} className="hb-notes-edge hb-notes-edge-head" aria-hidden="true"
          style={{ "--hb-notes-column": column, background: bandOf(i + 1) } as CSSProperties} />
      ))}
    </>
  );
}

/** A chapter's colour in a magazine, by its number: six of them, then round again (looks.css). 2 → the second;  7 → the first */
function bandOf(number: number): string {
  return `var(--hb-notes-band-${((number - 1) % 6) + 1})`;
}

/** A title in its halves (looks.ts): plain, they read as one line with the dash between them; a look with paper of its
 *  own sets the second half under the first and leaves the dash out. */
function Halves({ title }: { title: string }) {
  const halves = halvesOf(title);
  if (halves.length < 2) return <>{title}</>;
  return <>{halves[0]}<span className="hb-notes-between"> — </span><span className="hb-notes-second">{halves[1]}</span></>;
}

/** The line under the cover's title, in its pieces, so that a look can set them apart. */
function Pieces({ by }: { by: string }) {
  return piecesOf(by).map((piece, i) => (
    <span key={i} className="hb-notes-piece">{i > 0 && <span className="hb-notes-between"> · </span>}{piece}</span>
  ));
}

function Chevron({ back = false }: { back?: boolean }) {
  let path = "m9 5 7 7-7 7";
  if (back) path = "m15 5-7 7 7 7";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
  );
}

/** Whether a figure is a plate, which gets a page of its own after the chapter's text.
 *    a photo or a painting (image), a film of numbers (motion) → true;  a drawing, a chart, a table → false (it sits
 *    in the text) */
function isPlate(figure: Block): boolean {
  return figure.type === "image" || figure.type === "motion";
}

/** One section, a chapter: its number and title, its paragraphs with its figures between them, and its rule when it
 *  has one; the plates come last, each on its own page. */
function Section({ section, number, draw }: { section: NotesSection; number: number; draw: DrawChildren }) {
  const figures = section.figures ?? [];
  const plates = figures.filter(isPlate);
  const inText = figures.filter((figure) => !isPlate(figure));
  const count = section.paragraphs.length;
  return (
    <section className="hb-notes-section">
      <h3 className="hb-notes-heading" data-number={number}>
        <span className="hb-notes-number" aria-hidden="true">{number}</span>
        <span className="hb-notes-heading-title"><Halves title={section.title} /></span>
      </h3>
      {section.paragraphs.map((paragraph, i) => (
        <Fragment key={i}>
          <p className="hb-notes-text"><Prose text={paragraph} /></p>
          {inText.map((figure, j) => afterParagraph(j, inText.length, count) === i && (
            <div key={j} className="hb-notes-figure" data-kind={figure.type}>{draw([figure])}</div>
          ))}
        </Fragment>
      ))}
      {section.rule && (
        <p className="hb-notes-rule">
          <span className="hb-notes-rule-name">Remember</span>
          <span className="hb-notes-rule-text"><Prose text={section.rule} /></span>
        </p>
      )}
      {plates.map((plate, i) => (
        <div key={i} className="hb-notes-figure hb-notes-plate" data-kind={plate.type}>{draw([plate])}</div>
      ))}
    </section>
  );
}
