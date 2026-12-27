// A story shown full screen, as a presentation: the decisions. How long a slide stays while the story plays itself,
// and what colour the screen behind the slides is.
import { pointsOf } from "./layouts";
import type { StoryPoint, StorySlide } from "./read";

/** The shortest and longest a slide stays while the story plays itself, in ms. */
const STAY_MIN_MS = 4500, STAY_MAX_MS = 14000;
/** Reading time: ms for each character of a slide's title and words. */
const MS_A_CHARACTER = 45;
/** What a slide's blocks add: time to take in a chart or a table; a film plays for about eight seconds. */
const BLOCKS_MS = 4000, FILM_MS = 9500;

/** While a story plays, a list's rows arrive one at a time (story.css keeps the same times): the first after 300ms,
 *  each next one 350ms later, up to the tenth; a row takes 450ms to arrive. Then time to read them. */
const ROW_FIRST_MS = 300, ROW_STEP_MS = 350, ROW_ARRIVES_MS = 450, ROW_TURNS_MAX = 10, ROWS_READ_MS = 2000;

/**
 * How long the rows of a slide's longest list take to have all arrived while the story plays, or 0 with no list.
 *   a list of 4 rows → 1800 (300, then three steps of 350, then 450 to arrive);  12 rows → 3900 (as ten);  none → 0
 */
export function rowsArriveMs(slide: StorySlide): number {
  let most = 0;
  for (const block of slide.children ?? []) {
    if (block.type !== "list") continue;
    let rows = block.items.length;
    if (block.title) rows += 1;   // the list's heading takes the first turn
    most = Math.max(most, rows);
  }
  if (most === 0) return 0;
  const turns = Math.min(most, ROW_TURNS_MAX);
  return ROW_FIRST_MS + (turns - 1) * ROW_STEP_MS + ROW_ARRIVES_MS;
}

/**
 * How long a slide stays before the story moves on by itself: time to read its words, more for blocks to take in,
 * long enough for a film to play through, and for a list's rows to arrive and be read.
 *   a title of 20 characters, no words → 4500 (the least)
 *   a title of 20 and words of 100 (5400 to read), holding a chart → 9400
 *   the same, holding a film (a motion block) → 14000 (5400 + 9500, held to the most)
 *   a title of 20 (900 to read), holding a list of 12 rows → 6800 (900 + 3900 to arrive + 2000 to read them)
 */
export function stayMs(slide: StorySlide): number {
  const read = (slide.title.length + (slide.text?.length ?? 0)) * MS_A_CHARACTER;
  let stay = read;
  if (slide.children?.some((block) => block.type === "motion")) stay = read + FILM_MS;
  else if (slide.children) stay = read + Math.max(BLOCKS_MS, rowsArriveMs(slide) + ROWS_READ_MS);
  return Math.max(STAY_MIN_MS, Math.min(STAY_MAX_MS, stay));
}

/** While a story plays, how long a point stands before the next one comes: a moment, and time to read it.
 *    {head: "Panels cost half"} → 2120;  {head: "Pune", detail: "opens in March"} → 2210 */
export function pointMs(point: StoryPoint): number {
  return 1400 + (point.head.length + (point.detail?.length ?? 0)) * MS_A_CHARACTER;
}

/** How long a slide is shown in all while the story plays: each point but the last its time, then the slide's own.
 *    no points → what stayMs says;  three points of 16 letters → 2120 + 2120 + 4500 */
export function playMs(slide: StorySlide): number {
  let whole = stayMs(slide);
  for (const point of pointsOf(slide).slice(0, -1)) whole += pointMs(point);
  return whole;
}

/** A computed colour's parts: "rgb(20, 20, 24)" → [20, 20, 24, 1];  "rgba(0, 0, 0, 0)" → [0, 0, 0, 0];
 *  "color(srgb 0.1 0.1 0.1)" → null (not read) */
export function colourParts(colour: string): [number, number, number, number] | null {
  const found = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(colour.trim());
  if (!found) return null;
  let alpha = 1;
  if (found[4] !== undefined) alpha = Number(found[4]);
  return [Number(found[1]), Number(found[2]), Number(found[3]), alpha];
}

/** Whether a computed background is solid: nothing shows through it. A colour written in a way colourParts does
 *  not read (oklch, color()) is solid unless it ends in an alpha below 1.
 *    "rgb(250, 250, 250)" → true;  "rgba(0, 0, 0, 0.03)" → false;  "rgba(0, 0, 0, 0)" → false
 *    "oklch(0.2 0 0)" → true;  "color(srgb 0.5 0 0.5 / 0.4)" → false;  "transparent" → false */
export function isSolid(background: string): boolean {
  const parts = colourParts(background);
  if (parts) return parts[3] === 1;
  if (!background || background === "transparent") return false;
  const alpha = /\/\s*([\d.]+%?)\s*\)$/.exec(background);
  if (!alpha) return true;
  return alpha[1] === "1" || alpha[1] === "100%";
}

/** Whether a text colour is a light one (so the ground behind it must be dark).
 *    "rgb(245, 245, 247)" → true;  "rgb(31, 35, 40)" → false;  a colour that can't be read → false */
export function isLight(colour: string): boolean {
  const parts = colourParts(colour);
  if (!parts) return false;
  const [red, green, blue] = parts;
  return (red * 299 + green * 587 + blue * 114) / 1000 > 140;
}

/**
 * The colour of the screen behind a story shown full screen: the page's own ground, which is the first solid
 * background found walking up from the story. A card's own tint is see-through and does not count. Where nothing
 * solid is found, white under dark text and near-black under light text.
 *   backgrounds going up: transparent, rgba(0,0,0,0.03), rgb(250, 250, 250) → "rgb(250, 250, 250)"
 *   nothing solid, text rgb(245, 245, 247) → "#111214";  nothing solid, text rgb(31, 35, 40) → "#ffffff"
 */
export function groundOf(backgroundsGoingUp: string[], textColour: string): string {
  for (const background of backgroundsGoingUp) {
    if (isSolid(background)) return background;
  }
  if (isLight(textColour)) return "#111214";
  return "#ffffff";
}

/** The backgrounds from an element up to the page's root, nearest first, as the browser computed them. */
export function backgroundsAbove(el: Element): string[] {
  const found: string[] = [];
  for (let at: Element | null = el; at; at = at.parentElement) found.push(getComputedStyle(at).backgroundColor);
  return found;
}
