// A page turning, in the page (book.ts holds the geometry). For the length of a turn three things lie over the real
// book, which already shows the later of the two pages: a still copy of the earlier page, cut off at the crease; the
// part of the sheet folded over, its back to the reader; and the shadow the lifted paper casts. They are copies, so
// the real page underneath is never drawn twice by React, and whatever is on it (a chart, a film) keeps its state.
// They are thrown away when the turn ends.
import {
  backMatrix, cutBy, foldAt, foldedWidth, leanOf, liftOf, mirrorMatrix, mirrored, type Fold, type Matrix, type Point, type Sheet,
} from "./book";

export type Turn = {
  /** Puts the fold where it is this far through the turn (0: on the page it leaves; 1: on the page it goes to). */
  set: (progress: number) => void;
  /** Takes the copies away. */
  end: () => void;
};

/** The size of one page of the book, in CSS px, to the fraction: the columns are laid out to the fraction, and a
 *  rounded width would drift half a pixel a page (354.5px wide: page 10 would sit 5px off). */
export function pageSizeOf(book: HTMLElement): { width: number; height: number } {
  const used = getComputedStyle(book);
  let width = parseFloat(used.width);
  let height = parseFloat(used.height);
  // Where nothing is laid out to the fraction (or at all), the whole-pixel size stands in.
  if (!Number.isFinite(width)) width = book.clientWidth;
  if (!Number.isFinite(height)) height = book.clientHeight;
  return { width, height };
}

/** What a copy does not carry over by itself, for every element inside the book that has any: how far it is
 *  scrolled (a tall figure, a wide table), and the picture on a canvas. `index` is the element's place among all
 *  the elements inside the book, the same in every copy. */
type Kept = { index: number; top: number; left: number; canvas: HTMLCanvasElement | null };

function keptOf(book: HTMLElement): Kept[] {
  const kept: Kept[] = [];
  Array.from(book.querySelectorAll("*")).forEach((el, index) => {
    let canvas: HTMLCanvasElement | null = null;
    if (el instanceof HTMLCanvasElement) canvas = el;
    if (el.scrollTop !== 0 || el.scrollLeft !== 0 || canvas) kept.push({ index, top: el.scrollTop, left: el.scrollLeft, canvas });
  });
  return kept;
}

/** Gives a copy of the book (already in the page) what `keptOf` found in the book. */
function giveKept(pane: HTMLElement, kept: Kept[]) {
  if (!kept.length) return;
  const copies = pane.querySelectorAll("*");
  for (const { index, top, left, canvas } of kept) {
    const copy = copies[index];
    if (!copy) continue;
    copy.scrollTop = top;
    copy.scrollLeft = left;
    if (canvas && copy instanceof HTMLCanvasElement && canvas.width > 0 && canvas.height > 0) {
      copy.getContext("2d")?.drawImage(canvas, 0, 0);
    }
  }
}

/** A still copy of the book, as large as the card and showing `page`. It is put in `into` here: a copy can only
 *  be scrolled, to its page and inside its figures, once it is in the document. */
function copyOf(book: HTMLElement, into: HTMLElement, page: number, size: { width: number; height: number }, kept: Kept[]): HTMLElement {
  const leaf = document.createElement("div");
  leaf.className = "hb-notes-leaf";
  // A window as wide as the book, so the copy lays out exactly as the book does.
  const pane = document.createElement("div");
  pane.className = "hb-notes-leaf-page";
  pane.style.width = `${size.width}px`;
  pane.style.height = `${size.height}px`;
  for (const child of Array.from(book.children)) pane.appendChild(child.cloneNode(true));
  // A copied player would load and play a second time. Its place is kept (giveKept counts the elements); the video's
  // cover, which lies under it, is what the page shows as it turns.
  for (const player of pane.querySelectorAll("iframe, video")) player.replaceWith(document.createElement("span"));
  leaf.appendChild(pane);
  into.appendChild(leaf);
  pane.scrollLeft = page * size.width;
  giveKept(pane, kept);
  return leaf;
}

function part(className: string): HTMLElement {
  const el = document.createElement("div");
  el.className = className;
  return el;
}

/** Cuts an element to a shape (its corners in px), or hides it when the shape is no shape (fewer than 3 corners:
 *  nothing is folded yet, or nothing is left lying). */
function cutTo(el: HTMLElement, shape: Point[]) {
  if (shape.length < 3) {
    el.style.visibility = "hidden";
    return;
  }
  const corners = shape.map((corner) => `${corner.x.toFixed(2)}px ${corner.y.toFixed(2)}px`).join(", ");
  el.style.visibility = "visible";
  el.style.clipPath = `polygon(${corners})`;
  el.style.setProperty("-webkit-clip-path", `polygon(${corners})`);
}

function moveBy(el: HTMLElement, matrix: Matrix) {
  el.style.transform = `matrix(${matrix.map((n) => n.toFixed(5)).join(", ")})`;
}

/** Lays a band of shading along the crease: `wide` px across, starting `from` px to the right of it (less than 0:
 *  to its left), and longer than the card both ways. */
function layAlong(band: HTMLElement, fold: Fold, from: number, wide: number, long: number) {
  band.style.width = `${wide.toFixed(2)}px`;
  band.style.height = `${long}px`;
  const lean = leanOf(fold).toFixed(5);
  band.style.transform = `translate(${fold.at.x.toFixed(2)}px, ${fold.at.y.toFixed(2)}px) rotate(${lean}rad) translate(${from.toFixed(2)}px, ${-long / 2}px)`;
}

/**
 * Begins a turn from one page to another: makes its copies in `holder` (a box over the book) and returns the
 * handle that moves them. `spread`: the card shows two pages, as an open book. The book itself must already show
 * the later of the two pages. Going back is the same turn run the other way.
 */
export function startTurn(book: HTMLElement, holder: HTMLElement, from: number, to: number, spread: boolean): Turn {
  const size = pageSizeOf(book);
  const kept = keptOf(book);
  const forward = to > from;
  const earlier = Math.min(from, to);
  const later = Math.max(from, to);
  // The sheet that turns: the whole card on a phone; the right-hand page of an open book.
  let sheet: Sheet = { spine: 0, width: size.width, height: size.height };
  if (spread) sheet = { spine: size.width / 2, width: size.width / 2, height: size.height };
  const card: Point[] = [{ x: 0, y: 0 }, { x: size.width, y: 0 }, { x: size.width, y: size.height }, { x: 0, y: size.height }];
  const long = 2 * (size.width + size.height);

  const whole = part("hb-notes-turn");
  holder.appendChild(whole);
  // The shadow of the lifted paper on the page it uncovers.
  const uncovered = part("hb-notes-turn-part");
  const cast = part("hb-notes-turn-band hb-notes-turn-cast");
  uncovered.appendChild(cast);
  whole.appendChild(uncovered);
  // The earlier page, as far as it still lies.
  const lying = copyOf(book, whole, earlier, size, kept);
  // The line down the middle of an open book, over the lying pages and under the paper that folds across it.
  if (spread) whole.appendChild(part("hb-notes-turn-spine"));
  // The part folded over. In an open book its back is the next left-hand page; a phone's page has a blank back,
  // with the print of its front showing through faintly.
  const lifted = part("hb-notes-flap-lift");
  const flap = part("hb-notes-flap");
  lifted.appendChild(flap);
  whole.appendChild(lifted);
  let back: HTMLElement;
  if (spread) {
    back = copyOf(book, flap, later, size, kept);
  } else {
    back = copyOf(book, flap, earlier, size, kept);
    back.classList.add("hb-notes-leaf-through");
  }
  back.classList.add("hb-notes-leaf-back");
  const curl = part("hb-notes-turn-band hb-notes-turn-curl");
  flap.appendChild(curl);

  function set(progress: number) {
    let turned = progress;
    if (!forward) turned = 1 - progress;
    const fold = foldAt(sheet, turned);
    const folded = cutBy(card, fold, true);
    const reach = foldedWidth(folded, fold);
    cutTo(lying, cutBy(card, fold, false));
    cutTo(uncovered, folded);
    cutTo(flap, folded.map((corner) => mirrored(fold, corner)));
    if (spread) moveBy(back, backMatrix(fold, sheet.spine));
    else moveBy(back, mirrorMatrix(fold));
    // The curl's shading covers the folded paper, from its far edge to the crease; its shadow falls to the right
    // of the crease, and both grow as more paper lifts.
    layAlong(curl, fold, -reach, reach, long);
    layAlong(cast, fold, 0, Math.min(70, 8 + reach * 0.5), long);
    whole.style.setProperty("--hb-notes-lift", liftOf(reach, turned).toFixed(3));
  }
  function end() {
    whole.remove();
  }
  set(0);
  return { set, end };
}
