// What the ✦ list knows about a prompt, apart from React: its blanks ("a [3]-day trip to [Mussoorie]" → "3",
// "Mussoorie"), its text with them filled in, and a saved prompt read as a recipe (its first line as the title, the
// blocks its words mention).

/** A shipped recipe (core/prompts/templates.json), or a saved prompt read as one. */
export type Recipe = {
  id: string;
  title: string;
  glyph: string;
  /** Block kinds, top to bottom: ["upnext", "calendar", "table", ...]. */
  blocks: string[];
  /** A label per blank: {"Mussoorie": "Place"}. Saved prompts have none. */
  fields: Record<string, string>;
  text: string;
};

/** Each block kind's name: in a row's second line, and on a sketch's shape when you hover it. */
export const BLOCK_NAMES: Record<string, string> = {
  upnext: "Up next",
  calendar: "Calendar",
  tabs: "Day tabs + timeline",
  table: "Table",
  line: "Line chart",
  bar: "Bar chart",
  buttons: "Suggestions",
  kpis: "KPI tiles",
  callout: "Verdict",
  tiles: "Photo tiles",
  weather: "Weather",
  tasks: "Tasks",
  checklist: "Checklist",
  flow: "Flow + steps",
  flip: "Flash cards",
  progress: "Progress",
  calculator: "Calculator",
  streak: "Streak",
  heatmap: "Heatmap",
  sections: "Sections + charts",
  story: "Slides to swipe",
  motion: "Numbers that play",
  drawing: "Its own drawing",
  notes: "Notes like a book",
  video: "Video",
  options: "Option cards",
  gauge: "Gauge",
  funnel: "Funnel",
  pareto: "Pareto chart",
};

/** A saved prompt's blocks, from its words: "a table of fees" → table. Matched at a word's start ("flow", not
 *  "workflow"). A word that also means something else is matched as a phrase: "slides", not "sliders"; "like a book",
 *  not "book a hotel". */
const DETECT: [string, string][] = [
  ["up next", "upnext"], ["calendar", "calendar"], ["tabs", "tabs"], ["timeline", "tabs"], ["table", "table"],
  ["line chart", "line"], ["bar chart", "bar"], ["kpi", "kpis"], ["callout", "callout"], ["verdict", "callout"],
  ["tiles", "tiles"], ["photo", "tiles"], ["weather", "weather"], ["tasks", "tasks"], ["checklist", "checklist"],
  ["flow", "flow"], ["flash card", "flip"], ["progress", "progress"], ["slider", "calculator"],
  ["calculator", "calculator"], ["streak", "streak"], ["heatmap", "heatmap"], ["section", "sections"],
  ["button", "buttons"], ["slides?\\b", "story"], ["presentation", "story"], ["bar race", "motion"], ["race of", "motion"],
  ["moving numbers", "motion"], ["drawing", "drawing"], ["animated picture", "drawing"], ["like a book", "notes"],
  ["study notes", "notes"], ["page of a book", "notes"], ["video", "video"], ["option card", "options"],
  ["gauge", "gauge"], ["funnel", "funnel"], ["pareto", "pareto"],
];

const BLANK = /\[([^\]\n]+)\]/g;

export const blockName = (kind: string) => BLOCK_NAMES[kind] ?? kind;

/** The blanks in text order, each once: "[3]-day trip to [Goa], [3] stops" → ["3", "Goa"]. */
export function blanks(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(BLANK), (m) => m[1]))];
}

/** Splits a text at its blanks: "a [3]-day trip" → ["a ", "3", "-day trip"] (odd places are blanks). */
export const splitBlanks = (text: string): string[] => text.split(/\[([^\]\n]+)\]/);

/** A blank's own entry in a map of values or labels: a blank named [constructor] is a word, never Object's.
 *  ({}, "constructor") → undefined */
export function own(map: Record<string, string>, word: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(map, word) ? map[word] : undefined;
}

/** The text to send: each blank replaced by its value (or its own word when left empty), brackets gone.
 *  ("a [3]-day trip", {"3": "5"}) → "a 5-day trip" */
export function fillIn(text: string, values: Record<string, string>): string {
  return text.replace(BLANK, (_, word: string) => own(values, word)?.trim() || word);
}

/** The text with the values put in but the brackets kept, so a saved copy still has its fields:
 *  ("a [3]-day trip", {"3": "5"}) → "a [5]-day trip" */
export function fillKeepingBlanks(text: string, values: Record<string, string>): string {
  return text.replace(BLANK, (_, word: string) => `[${own(values, word)?.replace(/[[\]\n]/g, "").trim() || word}]`);
}

/** The blocks a saved prompt's words mention, in the order it first mentions them, like the board top to bottom:
 *  "A table of fees ... a bar chart" → ["table", "bar"]. */
export function detectBlocks(text: string): string[] {
  const low = text.toLowerCase();
  const first = new Map<string, number>();
  for (const [word, kind] of DETECT) {
    const at = low.search(new RegExp(`\\b${word}`));
    if (at >= 0 && at < (first.get(kind) ?? Infinity)) first.set(kind, at);
  }
  return [...first].sort((a, b) => a[1] - b[1]).map(([kind]) => kind);
}

/** A saved prompt's title: its first line without the "Draw a genui board for" opening, the brackets or the last
 *  full stop, 48 characters at most. "Make a genui board of my [Diwali] shopping." → "My Diwali shopping" */
export function titleOf(text: string): string {
  const first = text.trim().split("\n")[0];
  const plain = first.replace(/\[|\]/g, "").trim();
  const clean = first
    .replace(/^(draw|make|write)\s+(a\s+)?(genui\s+)?(board|report)\s+(for|of|on|comparing)?\s*/i, "")
    .replace(/\[|\]/g, "").replace(/ as a genui board\.?$/i, "").replace(/\.$/, "").trim() || plain;
  const chars = Array.from(clean);
  if (!chars.length) return "";  // a prompt of only brackets ("[ ]"): its caller names it
  return chars[0].toUpperCase() + chars.slice(1, 48).join("") + (chars.length > 48 ? "…" : "");
}

/** A saved prompt shown like a recipe. */
export function savedRecipe(text: string, index: number): Recipe {
  return { id: `mine-${index}`, title: titleOf(text) || "Prompt", glyph: "✦", blocks: detectBlocks(text), fields: {},
    text };
}

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** A recipe from the backend, made whole: an older backend sends only {"text", "kind"}, read like a saved prompt. */
export function toRecipe(raw: unknown, index: number): Recipe | null {
  const r = (raw ?? {}) as Partial<Record<keyof Recipe, unknown>>;
  if (!isText(r.text)) return null;
  const fields = r.fields && typeof r.fields === "object" && !Array.isArray(r.fields)
    ? Object.fromEntries(Object.entries(r.fields).filter(([, v]) => isText(v))) as Record<string, string> : {};
  return {
    id: isText(r.id) ? r.id : `recipe-${index}`,
    title: isText(r.title) ? r.title : titleOf(r.text),
    glyph: isText(r.glyph) ? r.glyph : "✦",
    blocks: Array.isArray(r.blocks) ? r.blocks.filter(isText) : detectBlocks(r.text),
    fields,
    text: r.text,
  };
}
