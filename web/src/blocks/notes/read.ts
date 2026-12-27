import type { Block } from "../../registry";
import { clean, cutAtWord, firstList, firstText, firstTextOrNumber, firstWords, keepFirst, type Trail } from "../../core/fields";
import type { ReadChild } from "../../core/types";
import { lookOf, type Look } from "./looks";

/** One section of a note: a title, its prose as paragraphs, and perhaps one rule to remember and up to three figures. */
export type NotesSection = { title: string; paragraphs: string[]; rule?: string; figures?: Block[] };
/** `cover`: the picture on the book's cover (an image or a drawing). `by`: the line under the title there. `look`: how
 *  the note is printed until its reader picks a look (looks.ts); a note without one is plain. */
export type NotesBlock = { type: "notes"; title: string; intro?: string; by?: string; cover?: Block; look?: Look; sections: NotesSection[] };

// What is drawn, a little more than the model is asked for (blocks/notes.py); anything longer is cut between words.
const TITLE_MAX = 90, INTRO_MAX = 700, BY_MAX = 50;
const SECTION_TITLE_MAX = 80, TEXT_MAX = 1400, RULE_MAX = 260;
const SECTIONS_MIN = 2, SECTIONS_MAX = 8;
const PARAGRAPHS_MAX = 6;
/** The most figures a section holds (blocks/notes.py CHILDREN_MAX): more would leave more pictures than prose. */
const FIGURES_MAX = 3;

const MARKS: Record<string, string> = {
  ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018", rsquo: "\u2019", quot: '"', apos: "'", mdash: "\u2014", ndash: "\u2013",
  hellip: "\u2026", nbsp: " ", amp: "&", deg: "\u00b0", times: "\u00d7",
};

/** Punctuation a model wrote as a web page's code, as the mark itself; a code not in the list stays as written.
 *    "&ldquo;We came in peace&rdquo;" → "“We came in peace”";  "R&D; more" → the same */
export function withMarks(text: string): string {
  return text.replace(/&([a-z]+);/g, (written, name: string) => MARKS[name] ?? written);
}

/** Section titles without a number of their own, when each is written with its place in the book: the page adds it.
 *    ["1. Two pumps", "2. One trip"] → ["Two pumps", "One trip"];  ["1. First", "Second"] → the same (not a count)
 *    ["1984", "1985"] → the same */
export function withoutNumbers(titles: string[]): string[] {
  const bare: string[] = [];
  for (const [i, title] of titles.entries()) {
    const found = /^(\d+)[.):]\s+(\S.*)$/.exec(title);
    if (!found || Number(found[1]) !== i + 1) return titles;
    bare.push(found[2]);
  }
  return bare;
}

/** A section's prose as paragraphs: split at blank lines, each with its inner line breaks made spaces, empty ones
 *  left out. Six at the most: what comes after the sixth joins it, so no words are lost.
 *    "One.\n\nTwo\nstill two." → ["One.", "Two still two."];  "  " → []
 *    eight short paragraphs → six, the last holding the sixth, seventh and eighth */
export function paragraphsOf(text: string): string[] {
  const pieces = text.split(/\n\s*\n/);
  const paragraphs: string[] = [];
  for (const piece of pieces) {
    const line = piece.replace(/\s+/g, " ").trim();
    if (line) paragraphs.push(line);
  }
  if (paragraphs.length <= PARAGRAPHS_MAX) return paragraphs;
  const kept = paragraphs.slice(0, PARAGRAPHS_MAX - 1);
  kept.push(paragraphs.slice(PARAGRAPHS_MAX - 1).join(" "));
  return kept;
}

/** Prose cut to `max` characters between words. A cut that lands inside **bold** would leave its opening stars on
 *  the page, so those are taken out.
 *    ("a **bold** word", 100) → the same;  ("so **compound interest wins** over time", 24) → "so compound interest…" */
export function cutProse(text: string, max: number): string {
  const whole = withMarks(text);
  const cut = cutAtWord(whole, max);
  const marks = cut.split("**").length - 1;
  if (cut === whole || marks % 2 === 0) return cut;
  const lastMark = cut.lastIndexOf("**");
  return cut.slice(0, lastMark) + cut.slice(lastMark + 2);
}

/** A title that is written as a number is still a title ("1939", "1984").
 *    ["", 1939] → "1939";  ["Copying"] → "Copying";  [null] → undefined */
function titleOf(values: unknown[], max: number): string | undefined {
  const found = firstTextOrNumber(values, Infinity);
  if (found === undefined) return undefined;
  return cutAtWord(withMarks(found), max);
}

/** The rule to remember, in the page's own marks; none written → undefined. */
function ruleOf(written: unknown): string | undefined {
  const rule = firstWords([written], RULE_MAX);
  return rule === undefined ? undefined : withMarks(rule);
}

/** Whether a block that was read is a story or a note, or holds one, however far down: neither is a figure.
 *    a story → true;  a row holding notes → true;  a chart → false */
function isAPageOfItsOwn(block: Block): boolean {
  if (block.type === "story" || block.type === "notes") return true;
  const children = (block as { children?: unknown }).children;
  if (!Array.isArray(children)) return false;
  return children.some((child) => isAPageOfItsOwn(child as Block));
}

/** A section's figures (`children`, also `figure` or `blocks`): the first three blocks that can be drawn, each read as
 *  any block is. A story or a note is not a figure (noted), and blocks after the third are left out (noted).
 *    {children: [{type: "flow", ...}, {type: "chart", ...}]} → [the flow, the chart];  none → undefined
 *    four charts → the first three, noting "kept the first 3 children of 4" */
function readFigures(section: any, here: Trail, depth: number, readChild: ReadChild): Block[] | undefined {
  let written = firstList([section.children, section.blocks]) ?? [];
  if (!written.length && section.figure && typeof section.figure === "object") written = [section.figure];
  const blocks: Block[] = [];
  written.forEach((child: any, i: number) => {
    const at = here.at("children").at(i);
    for (const block of readChild(child, at, depth + 1)) {
      if (isAPageOfItsOwn(block)) at.drop("a figure can't be a story or notes");
      else blocks.push(block);
    }
  });
  if (!blocks.length) return undefined;
  return keepFirst(blocks, FIGURES_MAX, here, "children");
}

/** The kinds of block that are a picture: the cover takes one. */
export const PICTURE_KINDS = ["image", "drawing"];

/** The cover's picture (`cover`: one block), read as any block is. Only a picture is one (noted otherwise).
 *    {cover: {type: "image", url: "https://..."}} → that image;  {cover: {type: "table", ...}} → none, noted */
function readCover(raw: any, here: Trail, depth: number, readChild: ReadChild): Block | undefined {
  if (!raw.cover || typeof raw.cover !== "object" || Array.isArray(raw.cover)) return undefined;
  const at = here.at("cover");
  for (const block of readChild(raw.cover, at, depth + 1)) {
    if (PICTURE_KINDS.includes(block.type)) return block;
    at.drop("a cover is an image or a drawing");
  }
  return undefined;
}

/**
 * notes: a study note set like a page of a book. A title, an opening paragraph (`intro`, also `lead`), then sections
 * in reading order; each a title (also `heading`), its prose (`text`, also `body`), and perhaps a `rule` to remember
 * and up to three figures (`children`: other blocks). The book's cover shows the title, `by` (a line under it) and `cover`
 * (one picture), when given; `look` is how it is printed ("newspaper", "cloth", ...; one not known is left out, noted).
 *   {type: "notes", title: "First principles", intro: "Most people copy.", sections: [
 *     {title: "Copying", text: "It is fast.\n\nIt hides the reasons.", rule: "Check the reasons."},
 *     {heading: "Reasoning", body: "Start from facts."}]}
 *   → {type: "notes", title: "First principles", intro: "Most people copy.", sections: [
 *       {title: "Copying", paragraphs: ["It is fast.", "It hides the reasons."], rule: "Check the reasons."},
 *       {title: "Reasoning", paragraphs: ["Start from facts."]}]}
 * Dropped, each with a note: a section without a title or without prose; sections past the 8th; the whole block when
 * it has no title or fewer than 2 sections are left.
 */
export function readNotes(raw: any, here: Trail, depth: number, readChild: ReadChild): NotesBlock | null {
  const title = titleOf([raw.title, raw.heading], TITLE_MAX);
  if (!title) return here.drop("notes needs a title");
  const sections: NotesSection[] = [];
  (firstList([raw.sections, raw.items]) ?? []).forEach((section: any, i: number) => {
    const at = here.at("sections").at(i);
    const heading = titleOf([section?.title, section?.heading], SECTION_TITLE_MAX);
    if (!heading) {
      at.drop("a section needs a title");
      return;
    }
    const text = firstText([section.text, section.body], Infinity);
    let paragraphs: string[] = [];
    if (text) paragraphs = paragraphsOf(cutProse(text, TEXT_MAX));
    if (!paragraphs.length) {
      at.drop("a section needs text");
      return;
    }
    sections.push(clean({
      title: heading, paragraphs, rule: ruleOf(section.rule), figures: readFigures(section, at, depth, readChild),
    }));
  });
  if (sections.length < SECTIONS_MIN) return here.drop("notes needs at least 2 sections");
  const titles = withoutNumbers(sections.map((section) => section.title));
  sections.forEach((section, i) => { section.title = titles[i]; });
  const intro = firstText([raw.intro, raw.lead], Infinity);
  let opening: string | undefined;
  if (intro) opening = cutProse(intro.replace(/\s+/g, " "), INTRO_MAX);
  const by = firstWords([raw.by, raw.author], BY_MAX);
  const cover = readCover(raw, here, depth, readChild);
  const look = lookOf(raw.look);
  if (raw.look && !look) here.at("look").drop("no such look; left plain");
  return clean({ type: "notes" as const, title, intro: opening, by, cover, look, sections: keepFirst(sections, SECTIONS_MAX, here, "sections") });
}
