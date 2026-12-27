// The sheet (for phones, core/phone.ts): an item's details rise from the bottom of the screen over a dim, the way a
// phone's own sheets do, so the page behind never jumps and a thumb reaches everything. One per board: Blocks places
// BoardInfoSheet inside the board root, and the sheet is a fixed layer drawn in place (no portal: Hermes gives
// plugins no react-dom), like the expanded board (host/BlockTag.tsx) and a photo opened large.
//   on an iPhone: tap a card → open = {…, mode: "sheet"} → the sheet slides up;  ✕, a tap on the dim, Esc, or a
//   drag down on its head → it slides away, and focus goes back to what opened it
// A modal dialog named by its title: focus moves to the title when it opens and Tab stays inside it. It holds an
// overlay layer (core/overlays.ts) while it is up, so Esc closes it only when nothing sits over it (a photo opened
// large from it closes first).
// Leaving: the board's open details are already gone while the sheet slides away, so BoardInfoSheet keeps the last
// details drawn for SHEET_LEAVE_MS (not at all for a reader who asked for less motion). A sheet that is leaving
// still takes taps: a second tap on the dim must not reach the card behind it.
// The chat behind stays still: only a part of the sheet that can itself scroll the way a swipe goes takes it
// (holdsSwipe), and a key that scrolls moves the details (scrollDetailsByKey).
import {
  useContext, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { lessMotion } from "../../lib/motion";
import { BlockSlot } from "../blockState";
import { isTopLayer, popLayer, pushLayer } from "../overlays";
import { InfoBoardContext, type InfoSum, type OpenInfo } from "./InfoBoard";
import { InfoContent } from "./InfoContent";
import { slotOf } from "./InfoPanel";

/** How long the sheet takes to slide away, in ms. info.css gives its leaving transition the same time. */
export const SHEET_LEAVE_MS = 240;

/** The board's sheet: the open details when they are open as a sheet, and for a moment after, while it leaves. */
export function BoardInfoSheet() {
  const board = useContext(InfoBoardContext);
  const cur = board?.open;
  // Never drawn for an ⓘ that has left the page (InfoBoard closes such details after this draw).
  const open = cur && cur.mode === "sheet" && cur.anchor.isConnected ? cur : null;
  const last = useRef<OpenInfo | null>(null);
  if (open) last.current = open;
  // `drawn` stays true from the first draw of a sheet until it has finished leaving.
  const [drawn, setDrawn] = useState(false);
  useLayoutEffect(() => {
    if (open) setDrawn(true);
  }, [open]);
  const leaving = !open && drawn;
  useEffect(() => {
    if (!leaving) return;
    if (lessMotion()) {
      setDrawn(false);
      return;
    }
    const timer = setTimeout(() => setDrawn(false), SHEET_LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  const shown = open ?? (leaving ? last.current : null);
  if (!board || !shown) return null;
  // Keyed by the opening, so new details get a fresh sheet (its own slide up, its own scroll and focus).
  return <InfoSheet key={shown.opening} open={shown} leaving={leaving} onClose={board.close} />;
}

/** Whether a drag on the sheet's head, let go here, closes it: pulled down a third of the sheet's height (never less
 *  than 48px, and 120px is always enough), or flicked downward after moving at least 24px. `speed` is px per ms at
 *  the moment of letting go.
 *    (150, 0, 600) → true;  (40, 0.9, 600) → true (a flick);  (40, 0.1, 600) → false;  (10, 2, 600) → false;
 *    (0, 0, 90) → false (a tap on the head of a short sheet is not a pull) */
export function dragCloses(dy: number, speed: number, height: number): boolean {
  const far = Math.max(48, Math.min(120, height / 3));
  if (dy >= far) return true;
  return dy >= 24 && speed > 0.5;
}

function scrollsOn(style: string): boolean {
  return style === "auto" || style === "scroll" || style === "overlay";
}

/** Which way a swipe or a wheel goes: across ("x") or up and down ("y"). */
export type Way = "x" | "y";

/** The way a move of (dx, dy) goes: across only when it moves further sideways than up or down.
 *    (4, 40) → "y";  (40, 3) → "x";  (0, 0) → "y" */
function wayOf(dx: number, dy: number): Way {
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/** Whether a swipe that starts on `target` and goes `way` is the sheet's own: some box between it and the sheet's
 *  layer can scroll that way (the details when they are longer than the sheet scroll up and down; a wide table
 *  inside them scrolls across). Any other swipe is stopped, so the chat behind the sheet never moves.
 *    down, on details longer than the sheet → true;  across, on a wide table → true;
 *    down, on a wide table inside details that fit → false;  on the dim or on the head → false */
export function holdsSwipe(target: EventTarget | null, layer: Element, way: Way): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== layer; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (way === "y" && scrollsOn(style.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
    if (way === "x" && scrollsOn(style.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

/** How long a finger may hold still before it lets go and still count as moving, in ms. */
const REST_MS = 80;

/** The finger's speed as it lets go, in px per ms: its last measured speed, or 0 once it has rested (held still for
 *  over 80 ms), so a quick pull that then stops is no flick.
 *    (0.9, 12) → 0.9;  (0.9, 400) → 0 */
export function speedAtRelease(speed: number, restedMs: number): number {
  return restedMs > REST_MS ? 0 : speed;
}

/** Ends whatever animation is moving the sheet (its rise, a settle back). While one runs, the sheet's own style
 *  cannot move it, so a finger that grabs it early would pull nothing. */
function endAnimations(el: HTMLElement): void {
  if (typeof el.getAnimations !== "function") return;
  for (const running of el.getAnimations()) running.finish();
}

const TAB_STOPS = [
  "a[href]", "button:not([disabled])", "input:not([disabled])", "select:not([disabled])", "textarea:not([disabled])",
  "summary", '[tabindex]:not([tabindex="-1"])',
].join(", ");

/** The sheet's controls that Tab can reach: the ones on screen. A control the browser does not draw (inside a closed
 *  fold, a hidden field) is passed over, or Tab would stop on something that cannot take focus. */
function tabStops(sheet: HTMLElement): HTMLElement[] {
  const all = Array.from(sheet.querySelectorAll<HTMLElement>(TAB_STOPS));
  return all.filter((el) => typeof el.checkVisibility !== "function" || el.checkVisibility());
}

/** Keeps Tab inside the sheet: Tab on its last control goes to its first, Shift+Tab on its first (or on the title,
 *  where focus starts) goes to its last. Every other Tab is the browser's. */
function keepTabInside(e: KeyboardEvent, sheet: HTMLElement): void {
  const stops = tabStops(sheet);
  if (!stops.length) {
    e.preventDefault();
    return;
  }
  const at = stops.indexOf(document.activeElement as HTMLElement);
  const inside = sheet.contains(document.activeElement);
  if (e.shiftKey && (at <= 0 || !inside)) {
    e.preventDefault();
    stops[stops.length - 1].focus();
  } else if (!e.shiftKey && (at === stops.length - 1 || !inside)) {
    e.preventDefault();
    stops[0].focus();
  }
}

/** How far an arrow key moves the details, in px. */
const LINE_PX = 40;

/** How far a key moves the details, in px (down is positive); null for a key that does not scroll. Space and the
 *  page keys move most of what is showing, the arrows a line or two, Home and End all the way.
 *    ("PageDown", false, 400) → 360;  (" ", true, 400) → -360 (Shift+Space);  ("ArrowUp", false, 400) → -40;
 *    ("End", false, 400) → Infinity;  ("a", false, 400) → null */
export function scrollForKey(key: string, shift: boolean, height: number): number | null {
  const page = Math.round(height * 0.9);
  if (key === " ") return shift ? -page : page;
  if (key === "PageDown") return page;
  if (key === "PageUp") return -page;
  if (key === "ArrowDown") return LINE_PX;
  if (key === "ArrowUp") return -LINE_PX;
  if (key === "End") return Infinity;
  if (key === "Home") return -Infinity;
  return null;
}

/** A key that scrolls, pressed while focus is on the sheet's head (the title, where focus starts, or ✕), moves the
 *  details. Focus there sits outside the part that scrolls, so the browser would move the chat behind the sheet.
 *  Space on ✕ stays a press of ✕, a key held with Ctrl, Alt or ⌘ is the browser's, and so is every key while focus
 *  is inside the details.
 *    focus on the title, PageDown → the details move down most of a screenful;  focus on ✕, Space → ✕ is pressed */
function scrollDetailsByKey(e: KeyboardEvent, sheet: HTMLElement): void {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const body = sheet.querySelector<HTMLElement>(".hb-info-body");
  const focused = document.activeElement;
  if (!body || !focused || !sheet.contains(focused) || body.contains(focused)) return;
  if (e.key === " " && focused.closest("button")) return;
  const by = scrollForKey(e.key, e.shiftKey, body.clientHeight);
  if (by === null) return;
  e.preventDefault();
  const end = Math.max(0, body.scrollHeight - body.clientHeight);
  body.scrollTop = Math.min(end, Math.max(0, body.scrollTop + by));
}

type Drag = { pointer: number; startY: number; lastY: number; lastAt: number; speed: number };

function InfoSheet({ open, leaving, onClose }: { open: OpenInfo; leaving: boolean; onClose: () => void }) {
  const layer = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const title = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  // What opened the sheet, as of this draw (a live update can draw it afresh).
  const anchor = useRef(open.anchor);
  anchor.current = open.anchor;

  // Focus moves in when the sheet opens …
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  // … and back to what opened it as soon as it starts to leave (or is taken away), if focus was still inside.
  const giveFocusBack = () => {
    const mark = anchor.current;
    if (sheet.current?.contains(document.activeElement) && mark.isConnected) mark.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (leaving) giveFocusBack();
  }, [leaving]);
  useLayoutEffect(() => {
    const node = sheet.current;
    return () => {
      const mark = anchor.current;
      if (node?.contains(document.activeElement) && mark.isConnected) mark.focus({ preventScroll: true });
    };
  }, []);

  // The keys are the sheet's while it is up and on top: Esc closes it, Tab stays inside it, and a key that scrolls
  // moves its details.
  useEffect(() => {
    if (leaving) return;
    const id = pushLayer();
    const onKey = (e: KeyboardEvent) => {
      if (!isTopLayer(id)) return;  // a photo opened over the sheet closes first
      if (e.key === "Escape") {
        e.stopImmediatePropagation();  // one keypress steps down exactly one layer
        onClose();
      } else if (e.key === "Tab" && sheet.current) {
        keepTabInside(e, sheet.current);
      } else if (sheet.current) {
        scrollDetailsByKey(e, sheet.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popLayer(id);
    };
  }, [leaving, onClose]);

  // The chat behind stays still. Not passive: a swipe that is not the sheet's own must be stopped. A finger's first
  // move, measured from where it came down, says which way its swipe goes; a wheel says so itself.
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    let cameDown: { x: number; y: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const finger = e.touches?.[0];
      cameDown = finger ? { x: finger.clientX, y: finger.clientY } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const finger = e.touches?.[0];
      const way = cameDown && finger ? wayOf(finger.clientX - cameDown.x, finger.clientY - cameDown.y) : "y";
      if (e.cancelable && !holdsSwipe(e.target, el, way)) e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      const turnedSideways = e.shiftKey && !e.deltaX;  // Shift turns a plain wheel across
      const way = turnedSideways ? "x" : wayOf(e.deltaX, e.deltaY);
      if (e.cancelable && !holdsSwipe(e.target, el, way)) e.preventDefault();
    };
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  // A drag on the head (the grab pill, the title row) pulls the sheet down with the finger. The sheet follows through
  // its own style, never through a redraw, so it keeps up with the finger.
  const drag = useRef<Drag | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (leaving || drag.current) return;
    const target = e.target as Element;
    const onHead = target.closest(".hb-info-sheet-grab, .hb-info-head") !== null;
    const onControl = target.closest("button, a") !== null;  // the ✕ keeps its own tap
    if (!onHead || onControl) return;
    if (sheet.current) endAnimations(sheet.current);  // a grab ends the rise, so the sheet follows from where it rests
    drag.current = { pointer: e.pointerId, startY: e.clientY, lastY: e.clientY, lastAt: e.timeStamp, speed: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = sheet.current;
    if (!d || !el || d.pointer !== e.pointerId) return;
    const elapsed = Math.max(1, e.timeStamp - d.lastAt);
    d.speed = (e.clientY - d.lastY) / elapsed;
    d.lastY = e.clientY;
    d.lastAt = e.timeStamp;
    el.style.transition = "none";
    el.style.transform = `translateY(${Math.max(0, e.clientY - d.startY)}px)`;
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = sheet.current;
    if (!d || !el || d.pointer !== e.pointerId) return;
    drag.current = null;
    el.style.transition = "";
    const pulled = Math.max(0, e.clientY - d.startY);
    const speed = speedAtRelease(d.speed, e.timeStamp - d.lastAt);
    if (e.type !== "pointercancel" && dragCloses(pulled, speed, el.offsetHeight)) {
      onClose();  // it leaves from where the finger let go (the effect below hands its place back to the sheet's css)
      return;
    }
    el.style.transform = "";  // let go early: it settles back up
  };
  // Leaving after a drag: the pulled-down place is dropped in the same draw that marks the sheet leaving, so it
  // slides on from where the finger let go and never jumps back up first.
  useLayoutEffect(() => {
    if (leaving && sheet.current) sheet.current.style.transform = "";
  }, [leaving]);

  const onDim = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!leaving && e.target === e.currentTarget) onClose();
  };
  const sum = open.sum && (open.sum.value || open.sum.badge) ? <SheetSum sum={open.sum} /> : undefined;
  return (
    <div ref={layer} className="hb-info-sheet-layer" onClick={onDim}
      {...(leaving ? { "data-leaving": "", "aria-hidden": true } : {})}>
      <div ref={sheet} className="hb-info-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}>
        <span className="hb-info-sheet-grab" aria-hidden="true" />
        <BlockSlot.Provider value={slotOf(open.id)}>
          <InfoContent title={open.title} meta={open.meta} info={open.info} compact onClose={onClose}
            titleId={titleId} titleRef={title} act={open.act} lead={sum} />
        </BlockSlot.Provider>
      </div>
    </div>
  );
}

/** The item's headline at the top of its sheet: the figure with its words under it, and the badge beside them. */
function SheetSum({ sum }: { sum: InfoSum }) {
  const badge = sum.pick ? "hb-chip hb-opt-badge hb-opt-badge-pick" : "hb-chip hb-chip-plain hb-opt-badge";
  return (
    <div className="hb-info-sum">
      {sum.value && (
        <div className="hb-info-sum-figure">
          <span className="hb-info-sum-value">{sum.value}</span>
          {sum.label && <span className="hb-info-sum-label">{sum.label}</span>}
        </div>
      )}
      {sum.badge && <span className={badge}>{sum.badge}</span>}
    </div>
  );
}
