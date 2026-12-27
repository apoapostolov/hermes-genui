// The decisions behind a motion block (Motion.tsx), as plain functions with nothing to draw: how fast the film
// runs, which two frames a moment lies between, what an item reads there, who is ahead in a race, where a
// bubble sits and how big it is, how much of a line is drawn so far, and the slices and stacks of the last two kinds.
import { niceTicks } from "../chart/geometry";

/** One bubble's reading: where it is on the two axes, and its size when the block gives one. */
export type Bubble = { x: number; y: number; size?: number };

/** How long the film takes from one frame to the next, in ms: about 8 seconds for all of it, never rushed and never
 *  dragging.
 *    3 frames → 1600;  9 frames → 1000;  40 frames → 450 */
export function frameMs(count: number): number {
  const each = 8000 / Math.max(1, count - 1);
  return Math.max(450, Math.min(1600, Math.round(each)));
}

/** A value part of the way from one to another: (10, 20, 0.25) → 12.5 */
export function between(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** A share of the way that starts and ends gently, for a bar changing places: 0 → 0;  0.5 → 0.5;  0.25 → 0.125 */
export function gently(share: number): number {
  if (share < 0.5) return 2 * share * share;
  return 1 - 2 * (1 - share) * (1 - share);
}

/** The two frames a moment of the film lies between, and how far it is from the first to the second.
 *    2.25 of 5 frames → {from: 2, to: 3, share: 0.25};  4 (the last) → {from: 4, to: 4, share: 0};  -1 → the first */
export function framesAt(moment: number, count: number): { from: number; to: number; share: number } {
  const last = Math.max(0, count - 1);
  const at = Math.max(0, Math.min(last, moment));
  const from = Math.floor(at);
  const to = Math.min(last, from + 1);
  return { from, to, share: at - from };
}

/** Which frame's label a moment shows: the nearer one.   2.25 → 2;  2.5 → 3;  9.9 of 5 frames → 4 */
export function frameNear(moment: number, count: number): number {
  return Math.max(0, Math.min(count - 1, Math.round(moment)));
}

/** Which frame a tap on a plot means: the one whose place along the plot is nearest. `first` and `last` are where
 *  the first and the last frame stand, in px.
 *    5 frames between 50 and 250: a tap at 60 → 0;  at 140 → 2;  at 240 → 4;  at 10 (left of the plot) → 0
 *    one frame alone → 0 */
export function frameAtX(x: number, first: number, last: number, count: number): number {
  if (count < 2 || last <= first) return 0;
  const along = (x - first) / (last - first);
  return frameNear(along * (count - 1), count);
}

/** A bar that was tapped, and the moment the film was at then. */
export type TappedBar = { frame: number; when: number };

/** Which bar has its numbers written out on a card: the one last tapped, while the film is still where it was
 *  then. A film that has moved on (played, or dragged along) closes the card.
 *    (bar 1 tapped with the film at 3, the film at 3) → 1;  (the same, the film at 3.4) → null
 *    (nothing tapped, the film at 2) → null */
export function barOpened(tapped: TappedBar | null, moment: number): number | null {
  if (tapped === null) return null;
  if (Math.abs(moment - tapped.when) > 0.001) return null;
  return tapped.frame;
}

/**
 * What a racing bar reads between two frames, and how much of it is seen: all of it between two readings; fading out
 * when the next frame has none; fading in when only the next has one; nothing (null) when neither has.
 *   (10, 20, 0.25) → {value: 12.5, shown: 1};  (10, null, 0.25) → {value: 10, shown: 0.75}
 *   (null, 20, 0.25) → {value: 20, shown: 0.25};  (null, null, 0.5) → null
 */
export function readingAt(from: number | null, to: number | null, share: number): { value: number; shown: number } | null {
  if (from !== null && to !== null) return { value: between(from, to, share), shown: 1 };
  if (from !== null) return { value: from, shown: 1 - share };
  if (to !== null) return { value: to, shown: share };
  return null;
}

/** Each item's place in a race at one frame: 0 for the highest value. Equal values keep the items' own order, and
 *  items with no reading come last.
 *    [120, 190, null, 190] → [2, 0, 3, 1] */
export function placesOf(values: (number | null)[]): number[] {
  const order = values.map((_, i) => i).sort((a, b) => {
    const left = values[a], right = values[b];
    if (left === null && right === null) return a - b;
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left || a - b;
  });
  const places: number[] = [];
  order.forEach((item, place) => { places[item] = place; });
  return places;
}

/** How many decimals the film's numbers are shown with: as many as the most exact one is written with, at most 2.
 *    [120, 3.9, 4.25] → 2;  [120, 90] → 0 */
export function decimalsFor(values: number[]): number {
  let most = 0;
  for (const value of values) {
    const written = String(value);
    const point = written.indexOf(".");
    if (point >= 0 && !written.includes("e")) most = Math.max(most, written.length - point - 1);
  }
  return Math.min(2, most);
}

/** A number rounded to so many decimals; one that rounds to nothing is 0, never "-0".
 *    (12.3456, 1) → 12.3;  (-0.2, 0) → 0 */
export function rounded(value: number, decimals: number): number {
  const round = Number(value.toFixed(decimals));
  if (round === 0) return 0;
  return round;
}

/** An axis: the values at its two ends, the round values written along it, and whether it is a log axis. */
export type Scale = { low: number; high: number; ticks: number[]; log: boolean };

/** The round values a log axis may end at or write: 1, 2 and 5 times each power of ten, from the power under
 *  `lowest` to the power above `highest`.   (900, 41000) → [100, 200, 500, 1000, 2000, ..., 50000, 100000, ...] */
function logSteps(lowest: number, highest: number): number[] {
  const steps: number[] = [];
  for (let power = Math.floor(Math.log10(lowest)); power <= Math.ceil(Math.log10(highest)); power++) {
    for (const times of [1, 2, 5]) steps.push(Number((times * 10 ** power).toPrecision(1)));
  }
  return steps;
}

/** A round value's first digit: 5000 → 5;  0.02 → 2;  100 → 1 */
function firstDigit(value: number): number {
  return Number(value.toExponential(0)[0]);
}

/**
 * The axis for some values. Plain: round ends that hold every value, with about four steps between. Log (asked for,
 * and every value above 0): it ends at the nearest of 1, 2, 5 times a power of ten on either side, and writes those
 * steps between; when that is more than six, only the 1s and 5s, then only the 1s, then every second or third 1.
 *   ([120, 90, 160], false) → {low: 80, high: 160, ticks: [80, 100, 120, 140, 160], log: false}
 *   ([800, 45000], true) → {low: 500, high: 50000, ticks: [500, 1000, 5000, 10000, 50000], log: true}
 *   ([], false) → {low: 0, high: 1, ticks: [0, 1], log: false}
 */
export function scaleOf(values: number[], log: boolean): Scale {
  if (!values.length) return { low: 0, high: 1, ticks: [0, 1], log: false };
  const lowest = Math.min(...values), highest = Math.max(...values);
  if (log && lowest > 0) {
    const steps = logSteps(lowest, highest);
    const low = Math.max(...steps.filter((step) => step <= lowest));
    const high = Math.min(...steps.filter((step) => step >= highest && step > low));
    let ticks = steps.filter((step) => step >= low && step <= high);
    if (ticks.length > 6) ticks = ticks.filter((step) => firstDigit(step) !== 2);
    if (ticks.length > 6) ticks = ticks.filter((step) => firstDigit(step) === 1);
    // A very wide range (cents to billions): every second or third power of ten is written, six at the most.
    if (ticks.length > 6) {
      const every = Math.ceil(ticks.length / 6);
      ticks = ticks.filter((_, i) => i % every === 0);
    }
    return { low, high, ticks, log: true };
  }
  const ticks = niceTicks(lowest, highest, 4);
  return { low: ticks[0], high: ticks[ticks.length - 1], ticks, log: false };
}

/** How far along its axis a value sits, from 0 (the low end) to 1 (the high end).
 *    100 on an axis from 80 to 160 → 0.25;  1000 on a log axis from 100 to 10000 → 0.5 */
export function along(scale: Scale, value: number): number {
  if (scale.log) return (Math.log10(value) - Math.log10(scale.low)) / (Math.log10(scale.high) - Math.log10(scale.low));
  return (value - scale.low) / (scale.high - scale.low);
}

/** A bubble's radius in px. Its AREA follows its size (so one twice the size looks twice as big, not four times),
 *  up to `biggest` for the largest size in the film, and never too small to tap. A film without sizes draws every
 *  bubble the same.
 *    (200, 800, 28) → 14;  (800, 800, 28) → 28;  (1, 800, 28) → 4;  (undefined, 0, 28) → 8 */
export function radiusOf(size: number | undefined, largest: number, biggest: number): number {
  if (size === undefined || largest <= 0) return 8;
  return Math.max(4, biggest * Math.sqrt(size / largest));
}

/**
 * Where a bubble is between two frames, and how much of it is seen (as readingAt: it fades in and out where a
 * frame has no reading for it). `place` turns a reading into a point on the screen, so a bubble moves in a straight
 * line on the screen whatever the axes are.
 *   between {x: 0, y: 0, size: 10} and {x: 10, y: 20, size: 30} at 0.5 → {x: 5, y: 10, size: 20, shown: 1, ...}
 */
export function bubbleAt(
  from: Bubble | null, to: Bubble | null, share: number, place: (bubble: Bubble) => { cx: number; cy: number },
): { cx: number; cy: number; x: number; y: number; size?: number; shown: number } | null {
  if (from === null && to === null) return null;
  if (from === null || to === null) {
    const only = (from ?? to) as Bubble;
    let shown = share;
    if (from !== null) shown = 1 - share;
    return { ...place(only), x: only.x, y: only.y, size: only.size, shown };
  }
  const start = place(from), end = place(to);
  let size: number | undefined;
  if (from.size !== undefined && to.size !== undefined) size = between(from.size, to.size, share);
  return {
    cx: between(start.cx, end.cx, share), cy: between(start.cy, end.cy, share),
    x: between(from.x, to.x, share), y: between(from.y, to.y, share), size, shown: 1,
  };
}

/** A point on the screen. */
export type Point = { x: number; y: number };

/**
 * How much of one item's line is drawn at a moment: its readings from the first frame up to the moment, as runs of
 * neighbours. A frame with no reading ends a run (the line is never drawn across a gap), and the run that reaches
 * the moment ends at the point between its two frames. `place(at, value)` turns a place in time (it may lie between
 * two frames) and a value into a point on the screen; below, p(at, value) stands for it.
 *   [10, 20, 30] at 1.5 → [[p(0, 10), p(1, 20), p(1.5, 25)]]
 *   [10, null, 30, 40] at 3 → [[p(0, 10)], [p(2, 30), p(3, 40)]]
 *   [10, null, 30] at 0.5 → [[p(0, 10)]] (the next frame has no reading: the line waits)
 *   [null, null, 5] at 1 → []
 */
export function lineSoFar(values: (number | null)[], moment: number, place: (at: number, value: number) => Point): Point[][] {
  const { from, to, share } = framesAt(moment, values.length);
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (let i = 0; i <= from; i++) {
    const value = values[i];
    if (value === null) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    run.push(place(i, value));
  }
  const here = values[from], next = values[to];
  if (share > 0 && here !== null && next !== null) run.push(place(from + share, between(here, next, share)));
  if (run.length) runs.push(run);
  return runs;
}

/**
 * The head of one item's line at a moment: where in time it is, what it reads, and how much of it is seen (as
 * readingAt: it waits and fades where the next frame has no reading, and fades in where only the next has one).
 *   [10, 20, 30] at 1.5 → {at: 1.5, value: 25, shown: 1}
 *   [10, null] at 0.25 → {at: 0, value: 10, shown: 0.75};  [null, 20] at 0.25 → {at: 1, value: 20, shown: 0.25}
 *   [null, null] at 0.5 → null
 */
export function headAt(values: (number | null)[], moment: number): { at: number; value: number; shown: number } | null {
  const { from, to, share } = framesAt(moment, values.length);
  const reading = readingAt(values[from], values[to], share);
  if (!reading) return null;
  let at = from + share;
  if (values[to] === null) at = from;
  else if (values[from] === null) at = to;
  return { at, value: reading.value, shown: reading.shown };
}

/** Which frames have their label written under a line film's axis: all of them when there is room, else every
 *  second, third... from the first, as few as it takes to fit.
 *    (5 frames, room for 6) → [0, 1, 2, 3, 4];  (12, 6) → [0, 2, 4, 6, 8, 10];  (40, 6) → [0, 7, 14, 21, 28, 35] */
export function labelsToWrite(count: number, room: number): number[] {
  const every = Math.max(1, Math.ceil(count / Math.max(1, room)));
  const written: number[] = [];
  for (let i = 0; i < count; i += every) written.push(i);
  return written;
}

/** Each value's share of them all, from 0 to 1; all 0 when there is nothing to share.
 *    [30, 10, 0] → [0.75, 0.25, 0];  [0, 0] → [0, 0] */
export function sharesOf(values: number[]): number[] {
  let total = 0;
  for (const value of values) total += value;
  if (total <= 0) return values.map(() => 0);
  return values.map((value) => value / total);
}

/** Each item's value between two frames, for a donut: a frame with no reading counts as 0 there, so its slice
 *  closes and opens instead of jumping.
 *    ([10, null], [20, 8], 0.5) → [15, 4] */
export function valuesBetween(from: (number | null)[], to: (number | null)[], share: number): number[] {
  return from.map((value, i) => between(value ?? 0, to[i] ?? 0, share));
}

// From this much of a turn, a slice is drawn as two halves (slicePath): at 0.99 its ends are still 1.9px apart on the
// smallest inner ring (radius 53), far more than the 0.1px they are rounded to.
const WHOLE_RING = 0.99;

/** The point on a circle a part of a turn round it, starting at the top and going clockwise.
 *    (100, 100, 50, 0) → {x: 100, y: 50};  (100, 100, 50, 0.25) → {x: 150, y: 100} */
export function onCircle(cx: number, cy: number, radius: number, turn: number): Point {
  const angle = turn * 2 * Math.PI;
  return { x: cx + radius * Math.sin(angle), y: cy - radius * Math.cos(angle) };
}

/**
 * The outline of one slice of a donut, as an SVG path: from one part of a turn to another (0 is the top, clockwise),
 * between an outer and an inner radius. A slice that is the whole ring, or all but a sliver of it, is drawn as two
 * halves: an arc whose two ends round to the same point draws nothing, and the slice would fill the hole instead.
 * A slice of nothing is "".
 *   (100, 100, 50, 30, 0, 0.25) → "M100.0 50.0A50 50 0 0 1 150.0 100.0L130.0 100.0A30 30 0 0 0 100.0 70.0Z"
 *   (85, 85, 83, 53, 0, 0.99987) → two halves (as one path its inner arc would start and end at "85.0 32.0")
 */
export function slicePath(cx: number, cy: number, outer: number, inner: number, from: number, to: number): string {
  if (to - from <= 0) return "";
  if (to - from >= WHOLE_RING) {
    const middle = from + (to - from) / 2;
    return slicePath(cx, cy, outer, inner, from, middle) + slicePath(cx, cy, outer, inner, middle, to);
  }
  const at = (radius: number, turn: number) => {
    const point = onCircle(cx, cy, radius, turn);
    return `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
  };
  let long = 0;
  if (to - from > 0.5) long = 1;
  return `M${at(outer, from)}A${outer} ${outer} 0 ${long} 1 ${at(outer, to)}L${at(inner, to)}A${inner} ${inner} 0 ${long} 0 ${at(inner, from)}Z`;
}

/** Where each item's piece of one stacked bar starts and ends, in the items' order from the bottom up; an item with
 *  no reading takes no room.
 *    [30, null, 10] → [{from: 0, to: 30}, {from: 30, to: 30}, {from: 30, to: 40}] */
export function stackOf(values: (number | null)[]): { from: number; to: number }[] {
  let top = 0;
  return values.map((value) => {
    const from = top;
    top += value ?? 0;
    return { from, to: top };
  });
}

/** What the items of one frame come to together: [30, null, 10] → 40 */
export function totalOf(values: (number | null)[]): number {
  let total = 0;
  for (const value of values) total += value ?? 0;
  return total;
}

/** How much of each frame's stacked bar stands at a moment, from 0 (not there yet) to 1 (all of it): every frame the
 *  film has passed stands whole, and the next one is growing, gently.
 *    (1.5, 4 frames) → [1, 1, 0.5, 0];  (0, 3) → [1, 0, 0];  (2, 3) → [1, 1, 1] */
export function barsStanding(moment: number, count: number): number[] {
  const { from, to, share } = framesAt(moment, count);
  const standing: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i <= from) standing.push(1);
    else if (i === to) standing.push(gently(share));
    else standing.push(0);
  }
  return standing;
}

/** Whether a unit is a word, written once above a race's bars and not after every value: on a phone "962 million"
 *  on each row leaves the bars no room. A sign or a short mark stays with its number.
 *    "million" → true;  "cups" → true;  "sold" → true
 *    "₹" → false ("₹962");  "%" → false;  "km" → false ("60 km");  undefined → false */
export function unitIsAWord(unit: string | undefined): boolean {
  if (!unit) return false;
  return unit.length > 2 && /^[\p{L}\s]+$/u.test(unit);
}
