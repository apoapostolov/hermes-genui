import {
  actsBeforeTheModel, clean, cutAtWord, firstList, firstText, firstWords, https, icon, keepFirst, NO_SEND, num, str,
  textOrNumber, type Trail,
} from "../../core/fields";
import type { ReadChild } from "../../core/types";
import type { IconName } from "../../lib/icons";
import type { Block } from "../../registry";
import { isWordsOnly, layoutNamed, type Layout } from "./layouts";
import { themeOf, type Theme } from "./themes";

export type StoryBar = { label: string; value: number };
export type StoryStop = { label: string; icon?: IconName };
/** A slide's one picture. `highlight` is the place of the bar or point to mark, counted from 0. */
export type StoryPicture =
  | { kind: "figure"; value: number; unit?: string; label?: string }
  | { kind: "bars"; items: StoryBar[]; unit?: string; highlight?: number }
  | { kind: "line"; data: number[]; x?: string[]; unit?: string; highlight?: number }
  | { kind: "flow"; stops: StoryStop[] }
  | { kind: "photo"; image: string; caption?: string }
  | { kind: "icon"; icon: IconName };
export type StoryButton = { label: string; run: string };
/** A line of an argument, with what explains it under it. */
export type StoryPoint = { head: string; detail?: string };
/** A slide shows blocks (`children`) or one picture, never both; it may have `points`, alone or beside a block; with
 *  none of these it is words only. `cover` is the opening slide made from the story's own title, `by` the line on it. */
export type StorySlide = {
  title: string; text?: string; by?: string; cover?: true; layout?: Layout; points?: StoryPoint[]; children?: Block[];
  picture?: StoryPicture; button?: StoryButton;
};
/** How one slide gives way to the next; left out, the slides move sideways. */
export type StoryTransition = "fade" | "zoom";
export type StoryBlock = { type: "story"; title?: string; theme?: Theme; transition?: StoryTransition; slides: StorySlide[] };

const TITLE_MAX = 70, TEXT_MAX = 180;
const SLIDES_MIN = 2, SLIDES_MAX = 12;
const POINTS_MAX = 6, POINT_MAX = 110;
const BARS_MIN = 2, BARS_MAX = 6;
const LINE_MIN = 3, LINE_MAX = 24;
const STOPS_MIN = 2, STOPS_MAX = 5;
const CHILDREN_MAX = 2;
const STORY_TITLE_MAX = 80;
const KINDS = ["figure", "bars", "line", "flow", "photo", "icon"];
/** The largest number a picture takes, either side of zero (blocks/story.py NUMBER_MAX): past it a line's scale
 *  overflows, and no figure a person reads is that long. */
const NUMBER_MAX = 1e15;
/** How much of an x label is drawn under a line. The whole label (up to 40) is what `highlight` is matched with. */
const TICK_MAX = 16;

/** A number a picture can draw, or null: finite and within NUMBER_MAX of zero.
 *    20000 → 20000;  -4.5 → -4.5;  "20000" → null;  NaN → null;  1e308 → null */
export function plainNumber(v: unknown): number | null {
  const value = num(v);
  if (value === null || Math.abs(value) > NUMBER_MAX) return null;
  return value;
}

/** The numbers of a line picture under the names models write: `data`, `values`, or `points` when they are numbers (lines
 *  of words there are the slide's points).   {points: [1, 2, 3]} → [1, 2, 3];  {points: ["Cheaper"]} → undefined */
function lineNumbers(slide: any): any[] | undefined {
  const points = firstList([slide.points]);
  const areNumbers = points !== undefined && points.some((point) => typeof point === "number");
  return firstList([slide.data, areNumbers ? points : undefined, slide.values]);
}

/**
 * Which picture a slide shows: the kind it names (also `show`, `picture`, `visual`), else the one its fields give
 * away; undefined for words only. A kind there is none of comes back as written, so the reader can note it.
 *   {kind: "Bars"} → "bars";  {value: 4} → "figure";  {items: [...]} → "bars";  {data: [1, 2, 3]} → "line"
 *   {stops: [...]} → "flow";  {image: "https://a/x.jpg"} → "photo";  {icon: "sun"} → "icon";  {title: "Hi"} → undefined
 * The lists are found under the other names models write too: bars; points, values; nodes.
 */
export function kindOf(slide: any): string | undefined {
  const named = firstText([slide.kind, slide.show, slide.picture, slide.visual], 20);
  if (named) return named.toLowerCase();
  if (plainNumber(slide.value) !== null) return "figure";
  if (firstList([slide.items, slide.bars])) return "bars";
  if (lineNumbers(slide)) return "line";
  if (firstList([slide.stops, slide.nodes])) return "flow";
  if (slide.image !== undefined && slide.image !== null) return "photo";
  if (str(slide.icon)) return "icon";
  return undefined;
}

/**
 * The place of the bar or point a slide marks: the label equal to `highlight` (as written, ignoring case and outer
 * spaces), counted from 0; undefined when nothing is marked or no label matches.
 *   ("saved", ["Paid", "Saved"]) → 1;  (6, ["0", "2", "4", "6"]) → 3;  ("Rent", ["Paid", "Saved"]) → undefined
 */
export function placeOf(highlight: unknown, labels: string[]): number | undefined {
  const wanted = textOrNumber(highlight, 40);
  if (wanted === undefined) return undefined;
  const place = labels.findIndex((label) => label.toLowerCase() === wanted.toLowerCase());
  if (place < 0) return undefined;
  return place;
}

function readBars(slide: any, here: Trail): StoryPicture | undefined {
  const bars: StoryBar[] = [];
  const written: any[] = firstList([slide.items, slide.bars]) ?? [];
  for (const item of written) {
    const label = firstText([item?.label, item?.name], 40);
    const value = plainNumber(item?.value);
    if (label && value !== null && value >= 0) bars.push({ label, value });
  }
  if (bars.length < BARS_MIN) {
    here.drop("bars needs at least 2 items with a label and a value of 0 or more");
    return undefined;
  }
  const items = keepFirst(bars, BARS_MAX, here, "bars");
  const highlight = placeOf(slide.highlight, items.map((bar) => bar.label));
  return clean({ kind: "bars" as const, items, unit: str(slide.unit, 12), highlight });
}

function readLine(slide: any, here: Trail): StoryPicture | undefined {
  const written = lineNumbers(slide) ?? [];
  const allNumbers = written.every((value) => plainNumber(value) !== null);
  if (!allNumbers || written.length < LINE_MIN) {
    here.drop("line needs data: at least 3 numbers");
    return undefined;
  }
  const data = keepFirst(written as number[], LINE_MAX, here, "points");
  // The labels are kept only when there is one for every number: a short list would mark the wrong points.
  // The marked point is found among the labels as written; what is drawn under the line is cut shorter.
  let x: string[] | undefined;
  let highlight: number | undefined;
  if (Array.isArray(slide.x) && slide.x.length === written.length) {
    const labels: string[] = slide.x.slice(0, data.length).map((label: unknown) => textOrNumber(label, 40) ?? "");
    highlight = placeOf(slide.highlight, labels);
    x = labels.map((label) => cutAtWord(label, TICK_MAX));
  }
  return clean({ kind: "line" as const, data, x, unit: str(slide.unit, 12), highlight });
}

function readFlow(slide: any, here: Trail): StoryPicture | undefined {
  const stops: StoryStop[] = [];
  const written: any[] = firstList([slide.stops, slide.nodes]) ?? [];
  for (const stop of written) {
    // A stop is a word, or {label (also name), icon}.
    const label = firstText([stop, stop?.label, stop?.name], 22);
    if (label) stops.push(clean({ label, icon: icon(stop?.icon) }));
  }
  if (stops.length < STOPS_MIN) {
    here.drop("flow needs at least 2 stops");
    return undefined;
  }
  return { kind: "flow", stops: keepFirst(stops, STOPS_MAX, here, "stops") };
}

/**
 * A slide's picture, or undefined for a slide of words only. A picture that can't be drawn (a kind there is none
 * of, a figure without a number) is left out with a note and the slide keeps its words.
 *   {kind: "figure", value: 20000, unit: "₹", label: "saved a year"} → the same
 *   {items: [{label: "Paid", value: 120000}, {name: "Saved", value: 200000}], highlight: "saved"}
 *     → {kind: "bars", items: [{label: "Paid", value: 120000}, {label: "Saved", value: 200000}], highlight: 1}
 *   {kind: "photo", image: "http://a/x.jpg"} → undefined, noted "photo needs an https image"
 * A photo is read from `image` only: that is the field the photo rule checks (tools/show_blocks.py).
 */
function readPicture(slide: any, here: Trail): StoryPicture | undefined {
  const kind = kindOf(slide);
  if (kind === undefined) return undefined;
  if (kind === "figure") {
    const value = plainNumber(slide.value);
    if (value === null) {
      here.drop("figure needs value: a number");
      return undefined;
    }
    return clean({ kind: "figure" as const, value, unit: str(slide.unit, 12), label: str(slide.label, 60) });
  }
  if (kind === "bars") return readBars(slide, here);
  if (kind === "line") return readLine(slide, here);
  if (kind === "flow") return readFlow(slide, here);
  if (kind === "photo") {
    const image = https(slide.image);
    if (!image) {
      here.drop("photo needs an https image");
      return undefined;
    }
    return clean({ kind: "photo" as const, image, caption: str(slide.caption, 80) });
  }
  if (kind === "icon") {
    const name = icon(slide.icon);
    if (!name) {
      here.drop("icon needs one of the icon names");
      return undefined;
    }
    return { kind: "icon", icon: name };
  }
  here.drop(`no picture of kind "${kind}": it is one of ${KINDS.join(", ")}`);
  return undefined;
}

/** A slide's button: {label (also text), run (also ask, message)}. One that would act before the model reads it
 *  ({label: "Go", run: "/reset"}) is left out with the note NO_SEND. */
function readButton(raw: any, here: Trail): StoryButton | undefined {
  if (raw === undefined || raw === null) return undefined;
  const label = firstText([raw.label, raw.text], 40);
  const run = firstText([raw.run, raw.ask, raw.message], 300);
  if (!label || !run) {
    here.drop("button needs a label and a run message");
    return undefined;
  }
  if (actsBeforeTheModel(run)) {
    here.drop(NO_SEND);
    return undefined;
  }
  return { label, run };
}

/** Whether a block that was read is a story or holds one, however far down.
 *    a story → true;  a row holding a story → true;  a row holding a chart → false */
function holdsAStory(block: Block): boolean {
  if (block.type === "story") return true;
  const children = (block as { children?: unknown }).children;
  if (!Array.isArray(children)) return false;
  return children.some((child) => holdsAStory(child as Block));
}

/** The blocks a slide holds (`children`, also `blocks`): the first two that can be drawn, each read as any block
 *  is. A story is not drawn inside a story, nor is a block that holds one (noted).
 *    {children: [{type: "chart", ...}, {type: "story", ...}]} → [chart], noting children.1 */
function readChildren(slide: any, here: Trail, depth: number, readChild: ReadChild): Block[] {
  const written = firstList([slide.children, slide.blocks]) ?? [];
  const blocks: Block[] = [];
  written.forEach((child: any, i: number) => {
    const at = here.at("children").at(i);
    for (const block of readChild(child, at, depth + 1)) {
      if (holdsAStory(block)) at.drop("a story can't sit inside a story");
      else blocks.push(block);
    }
  });
  return keepFirst(blocks, CHILDREN_MAX, here, "children");
}

/** A point as written: a line, or {title, text}. A line in two parts with a colon is a head and its detail, when the
 *  head is short.
 *    "Panels cost half" → {head: "Panels cost half"};  "Pune: opens in March" → {head: "Pune", detail: "opens in March"}
 *    {title: "Pune", text: "opens in March"} → the same;  "At 10:30 we meet" → {head: "At 10:30 we meet"};  7 → null */
export function readPoint(raw: any): StoryPoint | null {
  const line = firstWords([raw, raw?.title, raw?.label, raw?.head, raw?.text], POINT_MAX);
  if (!line) return null;
  if (typeof raw !== "string") {
    const detail = firstWords([raw.detail, raw.subtitle, raw.text], POINT_MAX);
    if (detail && detail !== line) return { head: line, detail };
    return { head: line };
  }
  const parts = /^(.{2,48}?):\s+(\S.*)$/.exec(line);
  if (parts) return { head: parts[1], detail: parts[2] };
  return { head: line };
}

/** A slide's points (also `bullets`): the first six that say something, or undefined. */
function readPoints(slide: any, here: Trail): StoryPoint[] | undefined {
  const points: StoryPoint[] = [];
  for (const raw of firstList([slide.points, slide.bullets]) ?? []) {
    const point = readPoint(raw);
    if (point) points.push(point);
  }
  if (points.length === 0) return undefined;
  return keepFirst(points, POINTS_MAX, here, "points");
}

/** The opening slide made from the story's own title, when the story does not open with one itself (a first slide of
 *  words only is one). A title in two halves is a title and the line under it.
 *    "Rooftop solar: is it worth it?" → {title: "Rooftop solar", text: "is it worth it?", cover: true}
 *    "Q3 review · leadership" → {title: "Q3 review", text: "leadership", cover: true} */
export function coverOf(title: string, by: string | undefined): StorySlide {
  const halves = /^(.{3,}?)(?:\s+[—–·|]\s+|:\s+)(.{3,})$/.exec(title);
  if (halves) return clean({ title: halves[1], text: halves[2], by, cover: true as const });
  return clean({ title, by, cover: true as const });
}

/** How the slides change: "fade" or "zoom" as written (any case); anything else, "slide" included, is left out and
 *  the slides move sideways.   "Fade" → "fade";  "slide" → undefined;  "spin" → undefined */
function readTransition(value: unknown): StoryTransition | undefined {
  const named = str(value, 10)?.toLowerCase();
  if (named === "fade" || named === "zoom") return named;
  return undefined;
}

/**
 * story: slides to swipe through, each a title, a line of words and something to look at: other blocks (`children`)
 * or one picture that moves when the slide arrives. A slide with blocks it can draw shows those and no picture.
 * The kind is read from `kind` (also `show`, `picture`, `visual`) or from the fields; `headline` is taken as the
 * title and `body` as the text, since models guess those names.
 *   {type: "story", slides: [{headline: "A smaller bill", value: 20000, unit: "₹"}, {title: "Where it goes",
 *    stops: ["Sun", {label: "Panel", icon: "sun"}, "Home"]}]}
 *   → {type: "story", slides: [{title: "A smaller bill", picture: {kind: "figure", value: 20000, unit: "₹"}},
 *      {title: "Where it goes", picture: {kind: "flow", stops: [{label: "Sun"}, {label: "Panel", icon: "sun"},
 *      {label: "Home"}]}}]}
 * A title keeps up to 70 characters and the text up to 180 (the model is asked for 60 and 160); longer ones are cut
 * between words and end in "…".
 * Dropped: a slide without a title; the whole block when fewer than 2 slides are left; slides past the 12th.
 * A story with a title that opens with a chart or a picture gets an opening slide made from the title (coverOf).
 */
export function readStory(raw: any, here: Trail, depth: number, readChild: ReadChild): StoryBlock | null {
  const written = firstList([raw.slides, raw.items, raw.cards]) ?? [];
  const slides: StorySlide[] = [];
  written.forEach((slide: any, i: number) => {
    const at = here.at("slides").at(i);
    const title = firstWords([slide?.title, slide?.headline, slide?.heading], TITLE_MAX);
    if (!title) {
      at.drop("slide needs a title");
      return;
    }
    const text = firstWords([slide.text, slide.body], TEXT_MAX);
    const points = readPoints(slide, at);
    const layout = layoutNamed(slide.layout);
    // Blocks it can draw take the picture's place: the picture's fields are then not read.
    const children = readChildren(slide, at, depth, readChild);
    if (children.length) {
      slides.push(clean({ title, text, layout, points, children, button: readButton(slide.button, at.at("button")) }));
      return;
    }
    const picture = readPicture(slide, at);
    slides.push(clean({ title, text, layout, points, picture, button: readButton(slide.button, at.at("button")) }));
  });
  if (slides.length < SLIDES_MIN) return here.drop("story needs at least 2 slides");
  const kept = keepFirst(slides, SLIDES_MAX, here, "slides");
  const title = str(raw.title, STORY_TITLE_MAX);
  const by = str(raw.by, 60);
  if (isWordsOnly(kept[0])) kept[0] = clean({ ...kept[0], by });
  else if (title) kept.unshift(coverOf(title, by));
  return clean({
    type: "story" as const, title, theme: themeOf(raw.theme), transition: readTransition(raw.transition), slides: kept,
  });
}
