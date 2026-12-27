// The arithmetic of a note's pages (Notes.tsx). The text flows through columns of a fixed height, one after the
// other to the right, and a page is one card's width of them. Everything is measured from the left edge of the
// first page, in px.

/** The page a place falls on, counted from 0.
 *    (20, 354) → 0 (the first page's text starts 20px in);  (374, 354) → 1;  (1090, 354) → 3
 *    (20, 0) → 0 (a card that is not laid out yet has one page) */
export function pageOfOffset(offset: number, pageWidth: number): number {
  if (pageWidth <= 0 || offset <= 0) return 0;
  return Math.floor(offset / pageWidth);
}

/** The paragraph a figure stands after, counted from 0: the figures are spread through the text, and the last one
 *  stands after the last paragraph.
 *    1 figure, 3 paragraphs → 2;  2 figures, 3 paragraphs → 1, 2;  3 figures, 3 paragraphs → 0, 1, 2
 *    2 figures, 1 paragraph → 0, 0 */
export function afterParagraph(figure: number, figures: number, paragraphs: number): number {
  return Math.max(0, Math.round(((figure + 1) * paragraphs) / figures) - 1);
}

/** The page a book rests on after a swipe: the nearest one, never before the first or past the last.
 *    (360, 354, 7) → 1;  (170, 354, 7) → 0;  (9000, 354, 7) → 6;  (0, 0, 1) → 0 */
export function restingPage(scrolled: number, pageWidth: number, pages: number): number {
  if (pageWidth <= 0) return 0;
  const nearest = Math.round(scrolled / pageWidth);
  return Math.max(0, Math.min(pages - 1, nearest));
}

// ---- Turning a page ----
// A page turns as paper does: its outer bottom corner lifts and the sheet folds over along a straight crease, which
// starts leaning at that corner and ends upright at the spine. Left of the crease the page still lies; right of it
// the next page shows; and the part folded over lies mirrored across the crease, its back to the reader. All of it
// is flat geometry (no depth), so every browser draws it the same.

export type Point = { x: number; y: number };
/** The crease of a turning page: a straight line through `at`, running `along` (a unit vector, down the page). */
export type Fold = { at: Point; along: Point };
/** The sheet that turns, in px from the card's top left: where its spine is, how wide and how tall it is. A phone's
 *  page has its spine at the card's left edge; an open book's right-hand page has it down the middle. */
export type Sheet = { spine: number; width: number; height: number };

/** How far the crease leans when the corner first lifts, in radians (about 17°). It stands up as the page turns. */
const LEAN = 0.3;

/**
 * Where the crease is when the sheet is `turned` of the way over (0: lying; 1: turned). Its foot runs along the
 * bottom edge from the outer corner to the spine, and it leans (top to the right) less and less: quickly at first,
 * so that the folded top corner rises little above the page once the whole height has lifted.
 *   a sheet 300 wide, 500 tall, spine at 0:
 *   turned 0   → through the bottom right corner (300, 500), leaning 17°: nothing is folded yet
 *   turned 0.5 → foot at (150, 500), leaning 4.3°
 *   turned 1   → upright at the spine (0, 500): the whole sheet is over
 */
export function foldAt(sheet: Sheet, turned: number): Fold {
  const lean = LEAN * (1 - turned) * (1 - turned);
  const foot = { x: sheet.spine + sheet.width * (1 - turned), y: sheet.height };
  return { at: foot, along: { x: -Math.sin(lean), y: Math.cos(lean) } };
}

/** How far the crease leans from upright, in radians (clockwise as the reader sees it). */
export function leanOf(fold: Fold): number {
  return Math.atan2(-fold.along.x, fold.along.y);
}

/** How far a point is from the crease, in px: more than 0 on the side that folds over (the right of a crease that
 *  runs down the page), less than 0 on the side that still lies.
 *    an upright crease at x = 150: (200, 40) → 50;  (100, 40) → -50 */
export function pastFold(fold: Fold, point: Point): number {
  return (point.x - fold.at.x) * fold.along.y - (point.y - fold.at.y) * fold.along.x;
}

/** A point's mirror image across the crease: where that spot of the paper lies once folded over.
 *    an upright crease at x = 150: (200, 40) → (100, 40) */
export function mirrored(fold: Fold, point: Point): Point {
  const fromX = point.x - fold.at.x;
  const fromY = point.y - fold.at.y;
  const alongIt = fromX * fold.along.x + fromY * fold.along.y;
  return { x: fold.at.x + 2 * alongIt * fold.along.x - fromX, y: fold.at.y + 2 * alongIt * fold.along.y - fromY };
}

/** One side of a shape cut by the crease: the part past it (`past` true) or the part before it. The shape's corners
 *  go round in order; so do the answer's. A shape wholly on the other side gives no corners.
 *    a 300 × 500 page cut by an upright crease at x = 150, past → (150,0) (300,0) (300,500) (150,500) */
export function cutBy(shape: Point[], fold: Fold, past: boolean): Point[] {
  let sign = -1;
  if (past) sign = 1;
  const kept: Point[] = [];
  shape.forEach((corner, i) => {
    const next = shape[(i + 1) % shape.length];
    const here = sign * pastFold(fold, corner);
    const there = sign * pastFold(fold, next);
    if (here >= 0) kept.push(corner);
    // The edge to the next corner crosses the crease: the crossing is a corner of the cut.
    if ((here > 0 && there < 0) || (here < 0 && there > 0)) {
      const share = here / (here - there);
      kept.push({ x: corner.x + (next.x - corner.x) * share, y: corner.y + (next.y - corner.y) * share });
    }
  });
  return kept;
}

/** A flat move of the page, as CSS takes it: matrix(a, b, c, d, e, f). */
export type Matrix = [number, number, number, number, number, number];

/** The move that lays the front of the folded part mirrored across the crease (the print showing through the
 *  back of the paper). */
export function mirrorMatrix(fold: Fold): Matrix {
  const { x: dx, y: dy } = fold.along;
  const a = 2 * dx * dx - 1;
  const b = 2 * dx * dy;
  const d = 2 * dy * dy - 1;
  const e = fold.at.x - (a * fold.at.x + b * fold.at.y);
  const f = fold.at.y - (b * fold.at.x + d * fold.at.y);
  return [a, b, b, d, e, f];
}

/** The move that lays the back of the folded part where it shows: in an open book the back of the right-hand page
 *  is the next left-hand page, which lies mirrored about the spine. So that page is mirrored about the spine and
 *  then across the crease: two mirrors, a plain turn of the page with nothing read backwards.
 *    an upright crease at x = 600, spine at 450: the next left-hand page is shifted 300 to the right, unturned */
export function backMatrix(fold: Fold, spine: number): Matrix {
  const [a, b, c, d, e, f] = mirrorMatrix(fold);
  // First x → 2·spine − x, then the mirror across the crease.
  return [-a, -b, c, d, e + a * 2 * spine, f + b * 2 * spine];
}

/** How far the folded part reaches from the crease, in px: the width of the paper turned over so far. */
export function foldedWidth(folded: Point[], fold: Fold): number {
  let widest = 0;
  for (const corner of folded) widest = Math.max(widest, pastFold(fold, corner));
  return widest;
}

/** Which way a finger on the book has chosen to go, from how far it has moved since it came down (px): nowhere yet
 *  while it is within 10px of where it landed; sideways (it turns the page) when it has moved further across than
 *  down; up or down (the chat scrolls) otherwise.
 *    (4, -3) → "undecided";  (-14, 3) → "sideways";  (5, 30) → "updown";  (12, -12) → "updown" */
export function fingerWay(across: number, down: number): "undecided" | "sideways" | "updown" {
  if (Math.abs(across) < 10 && Math.abs(down) < 10) return "undecided";
  if (Math.abs(across) > Math.abs(down)) return "sideways";
  return "updown";
}

/** How far the folded paper stands off the page, 0 (it lies flat: no shadow) to 1. It lifts as more of it folds
 *  over (all the way by 70px of fold), and comes down again as it lands on the far side.
 *    (reach 0, turned 0) → 0;  (35, 0.1) → 0.5;  (150, 0.5) → 1;  (300, 0.95) → 0.3;  (300, 1) → 0 */
export function liftOf(reach: number, turned: number): number {
  const landing = (1 - turned) * 6;
  return Math.max(0, Math.min(1, reach / 70, landing));
}

/** How far a finger must drag for a whole turn, in px. The folded corner travels two page widths in a turn (out at
 *  the edge, over, and down on the other side), and it stays under the finger. Going back on a phone there is no
 *  left-hand page to take hold of: there the crease itself follows the finger, one page width.
 *    (one page, going on, card 354) → 708;  (one page, going back, 354) → 354;  (open book, either way, 944) → 944 */
export function dragReach(spread: boolean, forward: boolean, cardWidth: number): number {
  if (spread) return cardWidth;
  if (forward) return 2 * cardWidth;
  return cardWidth;
}

/** How far a turn has gone when a finger has dragged this far the way the page turns: none for a drag the other
 *  way, all of it at the reach.
 *    (0, 708) → 0;  (177, 708) → 0.25;  (900, 708) → 1;  (-40, 708) → 0;  (150, 0) → 0 */
export function dragProgress(dragged: number, reach: number): number {
  if (reach <= 0) return 0;
  return Math.max(0, Math.min(1, dragged / reach));
}

/** Whether a page let go of after a drag this long (px, the way it turns) goes on over (true) or falls back.
 *    30 → false (a nudge);  80 → true;  200 → true */
export function turnsOver(dragged: number): boolean {
  return dragged >= 80;
}

/** A turn's pace: slow to lift, quick through the middle, slow to land.
 *    0 → 0;  0.25 → 0.0625;  0.5 → 0.5;  1 → 1 */
export function paced(share: number): number {
  if (share < 0.5) return 4 * share * share * share;
  return 1 - Math.pow(-2 * share + 2, 3) / 2;
}

/** The pace of a page let go of by a finger: it is already moving, so it only slows to land.
 *    0 → 0;  0.5 → 0.875;  1 → 1 */
export function landing(share: number): number {
  return 1 - Math.pow(1 - share, 3);
}
