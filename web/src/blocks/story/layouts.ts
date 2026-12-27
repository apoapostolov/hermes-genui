// How each slide of a story is laid out, decided from what is on it: the model says what a slide shows, never how it is
// arranged. Also the sizes: a slide is a stage 960 units wide, and everything on it is measured in those units, so the
// same slide fills a chat card and a projector.
import type { Block } from "../../registry";
import type { StoryPoint, StorySlide } from "./read";

export const LAYOUTS = ["title", "section", "statement", "number", "points", "compare", "visual"] as const;
/** title: the opening or the closing slide.  section: a few words that open a part.  statement: a sentence set large.
 *  number: one figure, very large.  points: lines that arrive one at a time.  compare: two blocks of a kind, side by
 *  side.  visual: a block or a picture, with its words beside it or above it. */
export type Layout = (typeof LAYOUTS)[number];
/** wide: a 16:9 slide.  tall: a phone held upright, where everything is one column. */
export type Shape = "wide" | "tall";

/** A section's title is this short; anything longer is a statement. */
const SECTION_MAX = 32;
/** A list with more rows than this stays a list. */
const POINTS_MAX = 6;

/** A layout by its name, else undefined:  "Number" → "number";  "grid" → undefined */
export function layoutNamed(written: unknown): Layout | undefined {
  if (typeof written !== "string") return undefined;
  const word = written.trim().toLowerCase();
  return LAYOUTS.find((layout) => layout === word);
}

/** Whether a slide has only its title and words. A lone icon counts as words only: it is drawn small above them.
 *    {title, text} → true;  {title, icon} → true;  {title, value: 4} → false;  {title, points} → false */
export function isWordsOnly(slide: StorySlide): boolean {
  if (slide.children || slide.points) return false;
  return slide.picture === undefined || slide.picture.kind === "icon";
}

/** The points a slide shows: its own, or the rows of a short list that is all it holds, when the rows are only words.
 *    {points: [{head: "Cheaper"}]} → those
 *    {children: [a list of 3 rows with a title and a subtitle]} → 3 points
 *    {children: [a list with values, or with 9 rows]} → none (it is drawn as a list) */
export function pointsOf(slide: StorySlide): StoryPoint[] {
  if (slide.points) return slide.points;
  if (slide.children?.length !== 1) return [];
  const [only] = slide.children;
  if (only.type !== "list" || only.title || only.items.length > POINTS_MAX) return [];
  const points: StoryPoint[] = [];
  for (const row of only.items) {
    const { title, subtitle, ...more } = row as { title: string; subtitle?: string };
    if (Object.keys(more).length > 0) return [];
    if (subtitle) points.push({ head: title, detail: subtitle });
    else points.push({ head: title });
  }
  return points;
}

/** Whether what is on a slide can be laid out as asked: a number slide needs a figure, a points slide its points, and
 *  the three that are words alone need a slide of words. */
function canBe(layout: Layout, slide: StorySlide): boolean {
  if (layout === "number") return slide.children === undefined && slide.picture?.kind === "figure";
  if (layout === "points") return pointsOf(slide).length > 0;
  if (layout === "compare") return slide.children?.length === 2;
  if (layout === "visual") return slide.children !== undefined || (slide.picture !== undefined && slide.picture.kind !== "icon" && slide.picture.kind !== "figure");
  return isWordsOnly(slide);
}

/** How a slide is laid out: as it asks, when what is on it can be; else by what is on it.
 *    the first or last slide, words only → "title";  words only in between: short and alone → "section", else "statement"
 *    one figure → "number";  points and nothing else → "points";  two charts → "compare";  anything else → "visual" */
export function layoutOf(slide: StorySlide, index: number, count: number): Layout {
  if (slide.layout && canBe(slide.layout, slide)) return slide.layout;
  if (slide.cover) return "title";
  if (isWordsOnly(slide)) {
    if (index === 0 || index === count - 1) return "title";
    if (!slide.text && !slide.picture && slide.title.length <= SECTION_MAX) return "section";
    return "statement";
  }
  if (slide.children === undefined && slide.picture?.kind === "figure") return "number";
  if (pointsOf(slide).length > 0 && (slide.children === undefined || slide.points === undefined)) return "points";
  if (slide.children?.length === 2 && slide.children[0].type === slide.children[1].type) return "compare";
  return "visual";
}

/** What reads best tall, with the words beside it. A table, a timeline or a row of tiles wants the slide's width. */
const BESIDE_THE_WORDS = new Set(["chart", "motion", "drawing", "video", "images", "heatmap", "layers", "flip", "calculator"]);

/** Whether a slide's words stand beside what it shows (true) or above it (false).
 *    one chart → true;  a table → false;  a chart and tiles → false;  a photo → true;  a flow of stops → false
 *    anything with points beside it → true */
export function isBeside(slide: StorySlide): boolean {
  if (slide.points) return true;
  if (slide.children) {
    const [first] = slide.children;
    // A calculator with a chart needs the whole width: its sliders stand beside its chart.
    if (first.type === "calculator" && first.chart) return false;
    // More cards than fit beside the words stand in rows under them.
    if (first.type === "flip" && first.cards.length > 4) return false;
    return slide.children.length === 1 && BESIDE_THE_WORDS.has(first.type);
  }
  const kind = slide.picture?.kind;
  return kind === "photo" || kind === "bars" || kind === "line";
}

function between(least: number, value: number, most: number): number {
  return Math.max(least, Math.min(most, value));
}

/** One unit of a slide, in px: a wide slide is 960 of them across, a phone's upright one about 390.
 *    (1280, "wide") → 1.33;  (880, "wide") → 0.92;  (390, "tall") → 1;  (0, "wide"), not laid out yet → 0.75 */
export function unitOf(width: number, shape: Shape): number {
  if (width <= 0) return 0.75;
  if (shape === "tall") return between(0.9, width / 390, 1.2);
  return width / 960;
}

/** Drawings whose own sums are made for small type. */
const DRAWN_TO_MEASURE = new Set(["chart", "motion", "heatmap", "layers", "simulate", "calculator", "drawing"]);
/** Small blocks that must fill a slide by themselves. */
const FEW_WORDS = new Set(["kpis", "stat", "progress", "list", "callout", "quote", "streak", "text"]);

/** The size of a block's own pixel (its --hb-px) on a slide, from the slide's unit: how large the block is set.
 *    a chart at 1.33 → 1.6 (never more: its labels would run into each other);  three tiles at 1.33 → 2.53
 *    four tiles at 1.33 → 2.13;  a table at 1.33 → 1.73;  anything on a phone at 1 → 1.05 */
export function pixelOf(block: Block, unit: number, shape: Shape, dense: boolean): number {
  let pixel: number;
  if (shape === "tall") pixel = between(1, 1.05 * unit, 1.15);
  else if (block.type === "chart" && (block.spec.type === "pie" || block.spec.type === "donut")) pixel = between(1, 1.05 * unit, 1.6);
  else if (block.type === "flow") pixel = between(1, 1.6 * unit - 0.08 * unit * Math.max(0, block.nodes.length - 4), 2.4);
  else if (DRAWN_TO_MEASURE.has(block.type)) pixel = between(1, 1.3 * unit, 1.6);
  else if (block.type === "kpis" && block.items.length > 3) pixel = between(1.1, 1.6 * unit, 2.6);
  else if (FEW_WORDS.has(block.type)) pixel = between(1.25, 1.9 * unit, 3);
  else pixel = between(1, 1.3 * unit, 2.2);
  if (dense) pixel = Math.max(1, pixel * 0.85);
  return Math.round(pixel * 100) / 100;
}

/** A slide's blocks as its shape shows them best. A wide slide is low: a flow of up to six boxes written to run down it
 *  runs across it instead.
 *    [a flow of 4, direction "down"] on a wide slide → the same flow, direction "right" */
export function fittedTo(shape: Shape, blocks: Block[]): Block[] {
  if (shape === "tall") return blocks;
  return blocks.map((block) => {
    if (block.type === "flow" && block.direction === "down" && block.nodes.length <= 6) return { ...block, direction: "right" };
    return block;
  });
}

/** How a timeline is set on a slide, from its stops: one column of up to three, two columns of more, past six without
 *  the notes under them (they would not fit), and past twelve in three columns. Any other block → undefined. */
export function timelineSet(block: Block): "one" | "two" | "crowded" | "packed" | undefined {
  if (block.type !== "timeline") return undefined;
  const stops = block.groups.reduce((sum, group) => sum + group.items.length, 0);
  if (stops > 12) return "packed";
  if (stops > 6) return "crowded";
  if (stops > 3) return "two";
  return "one";
}

/** The height a chart or a film is drawn at, in px: about half the slide beside its words, less under them, less
 *  again when two blocks share the slide. On a phone it has a height of its own.
 *    a 720px slide, beside → 403;  under → 302;  one of two, stacked → 245;  tall → 240 */
export function roomOf(height: number, shape: Shape, beside: boolean, blocks: number, dense: boolean): number {
  if (shape === "tall") return 240;
  let share = 0.42;
  if (beside) share = 0.56;
  else if (blocks > 1) share = 0.34;
  if (dense) share *= 0.8;
  return Math.round(between(150, height * share, 560));
}

/** How large the figure of a number slide is set, in units: as large as fits on one line.
 *    ("₹18,600", "wide") → 132;  ("62%", "wide") → 156;  ("₹2,94,059 Cr", "wide") → 100;  ("62%", "tall") → 86 */
export function figureUnits(text: string, shape: Shape): number {
  let size = 72;
  if (text.length <= 6) size = 156;
  else if (text.length <= 9) size = 132;
  else if (text.length <= 12) size = 100;
  if (shape === "tall") return Math.round(size * 0.55);
  return size;
}
