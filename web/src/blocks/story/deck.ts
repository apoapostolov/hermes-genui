// The story block's decisions, kept apart from the drawing (Story.tsx) so each can be read and tested on its own:
// which slide the row rests on, what a counting number shows, and where a line's points
// and labels go.

/** Which slide a story rests on: the one whose left edge is nearest to where the row is scrolled, never past the
 *  last. Each slide is as wide as the row.
 *    scrolled 0 in a 350px row of 5 → 0;  scrolled 340 → 1;  scrolled 9999 → 4;  a row not laid out yet (width 0) → 0 */
export function slideAt(scrolled: number, slideWidth: number, count: number): number {
  if (slideWidth <= 0 || count <= 0) return 0;
  const nearest = Math.round(scrolled / slideWidth);
  return Math.max(0, Math.min(count - 1, nearest));
}

/** How far along its slides a row is: 0 on the first, 1.5 half-way from the second to the third. A row that is not
 *  laid out yet (width 0) is on the slide it rests on.
 *    scrolled 0 in a 350px row → 0;  scrolled 525 → 1.5;  width 0, resting on slide 2 → 2 */
export function progressOf(scrolled: number, slideWidth: number, resting: number): number {
  if (slideWidth <= 0) return resting;
  return scrolled / slideWidth;
}

/** How much of a slide shows while a story fades or zooms from one slide to the next: all of it (1) when the row
 *  is on it, none (0) from half-way to its neighbour on. So one slide is gone before the next comes: the two are
 *  never seen through each other.
 *    slide 2 with the row at 2 → 1;  at 2.25 → 0.5;  at 2.5 → 0;  at 3 → 0;  slide 3 with the row at 2.75 → 0.5 */
export function shownAt(index: number, progress: number): number {
  const away = Math.abs(index - progress);
  return Math.max(0, 1 - 2 * away);
}

/** How many decimals a number is counted with: as many as it is written with, at most 2.
 *    20000 → 0;  8.5 → 1;  3.14159 → 2 */
export function decimalsOf(value: number): number {
  const written = String(value);
  const point = written.indexOf(".");
  if (point < 0 || written.includes("e")) return 0;
  return Math.min(2, written.length - point - 1);
}

/** What a counting number shows `elapsed` ms after it began, when it counts to `to` in `lasts` ms: quick at first,
 *  slowing into the figure, with the figure's own decimals.
 *    (20000, 0, 900) → 0;  (20000, 450, 900) → 17500;  (20000, 900, 900) → 20000;  (8.5, 450, 900) → 7.4 */
export function countAt(to: number, elapsed: number, lasts: number): number {
  if (lasts <= 0 || elapsed >= lasts) return to;
  if (elapsed <= 0) return 0;
  const left = 1 - elapsed / lasts;
  const eased = to * (1 - left * left * left);
  const scale = 10 ** decimalsOf(to);
  return Math.round(eased * scale) / scale;
}

/** How wide a bar is drawn, as a share of the widest: its value over the largest, never thinner than 2% so a small
 *  bar still shows, and nothing when every bar is nothing.
 *    (120000, 200000) → 0.6;  (200000, 200000) → 1;  (1, 200000) → 0.02;  (0, 0) → 0 */
export function barShare(value: number, largest: number): number {
  if (largest <= 0 || value <= 0) return 0;
  return Math.max(0.02, value / largest);
}

/** Bars stand one under another with their words above them while there are few, and turn into one tight row each
 *  when there are more, so six still fit the slide: 2 → true;  3 → true;  4 → false */
export function barsStacked(count: number): boolean {
  return count <= 3;
}

/** The drawing box of a line picture: an SVG 320 wide and 190 tall, the line between `left` and `right`, values
 *  between `top` and `bottom`. */
export const LINE_BOX = { width: 320, height: 190, left: 30, right: 290, top: 44, bottom: 146 };

export type Point = { x: number; y: number };

/** The bottom and top of a line's scale. The picture has no numbers up its side, so the line is measured from zero
 *  whenever its values are all on one side of it: a rise from 10,000 to 16,000 then looks like the 60% it is, not
 *  like a climb from nothing. Values on both sides of zero are measured from the lowest to the highest. A flat line
 *  gets as much room above as below, so it runs through the middle.
 *    [0, 40, 80] → {low: 0, high: 80};  [70, 75, 80] → {low: 0, high: 80};  [-80, -40] → {low: -80, high: 0}
 *    [-5, 5] → {low: -5, high: 5};  [3, 3, 3] → {low: 0, high: 6};  [0, 0, 0] → {low: 0, high: 1} */
export function lineScale(data: number[]): { low: number; high: number } {
  const lowest = Math.min(...data);
  const highest = Math.max(...data);
  if (lowest === 0 && highest === 0) return { low: 0, high: 1 };
  if (lowest === highest) {
    if (lowest > 0) return { low: 0, high: lowest * 2 };
    return { low: lowest * 2, high: 0 };
  }
  if (lowest >= 0) return { low: 0, high: highest };
  if (highest <= 0) return { low: lowest, high: 0 };
  return { low: lowest, high: highest };
}

/** Where a line's points are drawn: spread evenly from left to right, the lowest of the scale at the bottom.
 *    [0, 100, 200] → [{x: 30, y: 146}, {x: 160, y: 95}, {x: 290, y: 44}] */
export function linePoints(data: number[]): Point[] {
  const { low, high } = lineScale(data);
  const box = LINE_BOX;
  const step = (box.right - box.left) / Math.max(1, data.length - 1);
  return data.map((value, i) => {
    const share = (value - low) / (high - low);
    return { x: box.left + i * step, y: box.bottom - share * (box.bottom - box.top) };
  });
}

/** How far along the drawn line each point is, from 0 (its start) to 1 (its end), so a mark can appear as the
 *  line reaches it.
 *    three points in a straight line, evenly spaced → [0, 0.5, 1];  one point → [0] */
export function alongLine(points: Point[]): number[] {
  const reached = [0];
  for (let i = 1; i < points.length; i++) {
    const step = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    reached.push(reached[i - 1] + step);
  }
  const whole = reached[reached.length - 1];
  if (whole === 0) return reached;
  return reached.map((length) => length / whole);
}

export type Label = { x: number; y: number; anchor: "start" | "middle" | "end" };

/** Where a value is written beside its point: above it, centred; under it when the point is near the top; and
 *  pulled in from the picture's side edges so the words stay inside.
 *    {x: 160, y: 95} → {x: 160, y: 83, anchor: "middle"};  {x: 290, y: 44} → {x: 296, y: 32, anchor: "end"}
 *    {x: 30, y: 146} → {x: 24, y: 134, anchor: "start"};  {x: 160, y: 20} → {x: 160, y: 40, anchor: "middle"} */
export function labelBeside(point: Point): Label {
  let y = point.y - 12;
  if (y < 16) y = point.y + 20;
  if (point.x < 70) return { x: point.x - 6, y, anchor: "start" };
  if (point.x > 250) return { x: point.x + 6, y, anchor: "end" };
  return { x: point.x, y, anchor: "middle" };
}

/** Whether the line's last value is written at its end: yes, unless a marked point sits at the end or so close to
 *  it that the two values would run into each other (under 80 of the picture's 320 units apart).
 *    no mark → true;  mark at x 160, end at x 290 → true;  mark at x 238, end at 290 → false;  mark is the end → false */
export function endValueShows(points: Point[], marked: number | undefined): boolean {
  if (marked === undefined) return true;
  const end = points[points.length - 1];
  return end.x - points[marked].x >= 80;
}
