import { clean, firstList, keepFirst, str, textOrNumber, type Trail } from "../../core/fields";
import { plainNumber } from "../story/read";
import type { Bubble } from "./play";

/** What an axis measures. */
export type MotionAxis = { label?: string; unit?: string; log?: boolean };
export type RaceFrame = { label: string; values: (number | null)[] };
export type BubbleFrame = { label: string; values: (Bubble | null)[] };
/** The kinds that keep one number per item and frame: bars that race, lines, a donut, stacked bars. */
export type NumbersKind = "race" | "lines" | "donut" | "stack";
export type NumbersBlock = { type: "motion"; kind: NumbersKind; title?: string; unit?: string; items: string[]; frames: RaceFrame[] };
export type RaceBlock = NumbersBlock;
export type BubblesBlock = {
  type: "motion"; kind: "bubbles"; title?: string; x: MotionAxis; y: MotionAxis; size?: MotionAxis;
  items: string[]; frames: BubbleFrame[];
};
/** Lines read like a race, but a value may be below 0 and one item is enough. */
export type LinesBlock = NumbersBlock;
export type MotionBlock = NumbersBlock | BubblesBlock;

/** Whether a kind keeps one number per item and frame: "donut" → true;  "bubbles" → false;  "pie" → false */
export function isNumbersKind(kind: string | undefined): kind is NumbersKind {
  return kind === "race" || kind === "lines" || kind === "donut" || kind === "stack";
}

const FRAMES_MIN = 2, FRAMES_MAX = 40;

/** How many items a kind takes, fewest and most: one line is a film too; lines, slices and stacked pieces have eight
 *  colours to wear; a race and bubbles write each name beside its mark, so they take more.
 *    "lines" → {fewest: 1, most: 8};  "donut" → {fewest: 2, most: 8};  "stack" → {fewest: 2, most: 8}
 *    "race" → {fewest: 2, most: 12};  "bubbles" → {fewest: 2, most: 12} */
export function itemsFor(kind: string): { fewest: number; most: number } {
  if (kind === "lines") return { fewest: 1, most: 8 };
  if (kind === "donut" || kind === "stack") return { fewest: 2, most: 8 };
  return { fewest: 2, most: 12 };
}

/** Which kind a motion block is: the one it names, else the one its first value gives away.
 *    {kind: "Race"} → "race";  first value [120, 3.9] → "bubbles";  first value 120 → "race";  no value → undefined */
export function kindOf(raw: any): string | undefined {
  const named = str(raw.kind, 20);
  if (named) return named.toLowerCase();
  for (const frame of firstList([raw.frames]) ?? []) {
    for (const value of firstList([(frame as any)?.values]) ?? []) {
      if (Array.isArray(value)) return "bubbles";
      if (plainNumber(value) !== null) return "race";
    }
  }
  return undefined;
}

/** An axis as written: its name alone, or {label, unit, log}.   "Income" → {label: "Income"};  nothing → {} */
function readAxis(raw: any): MotionAxis {
  if (typeof raw === "string") return clean({ label: str(raw, 30) });
  if (!raw || typeof raw !== "object") return {};
  let log: true | undefined;
  if (raw.log === true) log = true;
  return clean({ label: str(raw.label, 30), unit: str(raw.unit, 12), log });
}

/** One reading of a racing bar, a slice or a stacked piece: a number of 0 or more, else none.
 *    120 → 120;  -5 → null;  "120" → null */
function readBar(value: unknown): number | null {
  const read = plainNumber(value);
  if (read === null || read < 0) return null;
  return read;
}

/** One reading on a line: any plain number, else none.   120 → 120;  -5 → -5;  "120" → null */
function readPoint(value: unknown): number | null {
  return plainNumber(value);
}

/** One bubble's reading: [x, y] or [x, y, size] of plain numbers (size 0 or more; x above 0 on a log axis), else none.
 *    [120, 3.9, 200] → {x: 120, y: 3.9, size: 200};  [120, 3.9] → {x: 120, y: 3.9};  [120] → null */
function readBubble(value: unknown, logX: boolean): Bubble | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const x = plainNumber(value[0]), y = plainNumber(value[1]);
  if (x === null || y === null) return null;
  if (logX && x <= 0) return null;
  if (value.length < 3) return { x, y };
  const size = plainNumber(value[2]);
  if (size === null || size < 0) return { x, y };
  return { x, y, size };
}

/**
 * motion: items measured at several points in time, played like a film. `items` are the names, in one fixed order;
 * each frame has a `label` (its point in time) and one value per item in that order.
 *   {type: "motion", kind: "race", unit: "cups", items: ["North", "South"],
 *    frames: [{label: "Jan", values: [120, 90]}, {label: "Feb", values: [130, "?"]}]}
 *   → {type: "motion", kind: "race", unit: "cups", items: ["North", "South"],
 *      frames: [{label: "Jan", values: [120, 90]}, {label: "Feb", values: [130, null]}]}
 * A value it can't read is no reading (null): that item fades out for that frame. Dropped, each with a note: a frame
 * without a label or with fewer values than items; items past the most its kind takes (itemsFor) and frames past the
 * 40th; the whole block when its kind is unknown, when it has too few named items, or when fewer than 2 frames are
 * left.
 */
export function readMotion(raw: any, here: Trail): MotionBlock | null {
  const kind = kindOf(raw);
  if (kind !== "bubbles" && !isNumbersKind(kind)) return here.drop("motion needs kind: lines, race, bubbles, donut or stack");
  const written = firstList([raw.items]) ?? [];
  const names = written.map((name) => str(name, 30));
  const { fewest, most } = itemsFor(kind);
  if (names.length < fewest || names.some((name) => !name)) return here.drop(`motion needs items: ${fewest}-${most} names`);
  const items = keepFirst(names as string[], most, here, "items");
  const x = readAxis(raw.x);
  const logX = kind === "bubbles" && x.log === true;

  // The kinds that keep one number per item and frame share `numbers`.
  const numbers: RaceFrame[] = [];
  const bubbles: BubbleFrame[] = [];
  (firstList([raw.frames]) ?? []).forEach((frame: any, i: number) => {
    const at = here.at("frames").at(i);
    const label = textOrNumber(frame?.label, 16);
    if (!label) {
      at.drop("a frame needs a label");
      return;
    }
    const values = firstList([frame.values]) ?? [];
    if (values.length < names.length) {
      at.drop(`a frame needs ${names.length} values: one per item`);
      return;
    }
    const mine = values.slice(0, items.length);
    if (kind === "lines") numbers.push({ label, values: mine.map(readPoint) });
    else if (kind !== "bubbles") numbers.push({ label, values: mine.map(readBar) });
    else bubbles.push({ label, values: mine.map((value) => readBubble(value, logX)) });
  });

  const title = str(raw.title, 80);
  if (kind !== "bubbles") {
    if (numbers.length < FRAMES_MIN) return here.drop("motion needs at least 2 frames");
    const frames = keepFirst(numbers, FRAMES_MAX, here, "frames");
    return clean({ type: "motion" as const, kind, title, unit: str(raw.unit, 12), items, frames });
  }
  if (bubbles.length < FRAMES_MIN) return here.drop("motion needs at least 2 frames");
  let size: MotionAxis | undefined;
  if (raw.size !== undefined && raw.size !== null) size = readAxis(raw.size);
  return clean({
    type: "motion" as const, kind: "bubbles" as const, title, x, y: readAxis(raw.y), size, items,
    frames: keepFirst(bubbles, FRAMES_MAX, here, "frames"),
  });
}
