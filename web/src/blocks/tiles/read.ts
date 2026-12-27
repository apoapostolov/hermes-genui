// tiles: cover cards to explore; a tap puts a question in the composer (ask) or sends a message (run).
// A tile may also say what an option is worth weighing by: one short figure (`value`, with `value_label` under it), up
// to three `facts`, a `badge`, and `pick` on the one the model recommends. A block with any of these is drawn as
// option cards (Tiles.tsx) in place of covers.
import { actsBeforeTheModel, clean, cutAtWord, firstList, https, icon, keepFirst, NO_SEND, str, textOrNumber, type Trail } from "../../core/fields";
import type { IconName } from "../../lib/icons";
import { readItemInfo } from "../../core/info/read";
import type { ItemInfo } from "../../core/info/types";
import type { ReadChild } from "../../core/types";

/** One line of an option card's facts: a quiet label and its value.   {label: "Drive", value: "2 h"} */
export type TileFact = { label: string; value: string };
export type TileItem = {
  title: string; subtitle?: string; image?: string; icon?: IconName; ask?: string; run?: string;
  /** An option card's figure and the words under it, its badge, whether it is the one recommended, and its facts. */
  value?: string; valueLabel?: string; badge?: string; pick?: boolean; facts?: TileFact[];
} & ItemInfo;
export type TilesBlock = { type: "tiles"; items: TileItem[] };

const MAX_TILES = 8;
// An option card's figure is drawn large, so it is short: "₹4,200", "2 h 40 m", "4.6". A longer `value` is words, and
// is read the way it always was, as part of the line under the title.
const VALUE_MAX = 14;
const VALUE_LABEL_MAX = 32;
const BADGE_MAX = 18;
const MAX_FACTS = 3;
const FACT_LABEL_MAX = 24;
const FACT_VALUE_MAX = 40;
// The subtitle is the tile's readable decision reason, shown in up to three lines on a card that keeps its cover
// shape (the height comes from the aspect-ratio, never from the text). So the reader cuts the reason to what three
// lines hold — about 120 characters — between words, never mid-word; the rest ends in "…". cutAtWord does that
// while a space sits in the back half of the room and otherwise falls back to slicing one long unbroken run, so
// the tiles cut below repairs that slice: a cover never paints half a word. (The catalog asks for a few words;
// this cut is what keeps a two-sentence reason off a cover when a model writes one anyway.)
const SUBTITLE_MAX = 120;
// The fields a tile's title may come in, best first: models often write a `label` (or only a `text`) for a card.
const TITLE_FIELDS = ["title", "label", "name", "caption", "text"];
// The fields that say more about the tile, in the order they're joined under the title.
const MORE_FIELDS = ["subtitle", "value", "text", "caption", "note", "description"];

/**
 * The tiles subtitle cut, built on the shared cutAtWord: at most SUBTITLE_MAX characters, always cut between whole
 * words, "…" marking what was left out. cutAtWord already does this while a space falls in the back half of the
 * room; when one unbroken run takes the room it falls back to slicing the run, and here that partial word is
 * dropped instead — the whole words that fit stay. Which branch the helper took is read from its own condition on
 * the text, never from its answer: the answer has already dropped the comma or dash left at a good boundary, and
 * mistaking that strip for a slice would throw away a fitting word. When not even the first word fits the answer
 * is "": the tile goes without a subtitle rather than paint half a word.
 *   ("short " + "b".repeat(200)) → "short…";  ("…express, " + "b"×60) → "…express…";  ("u".repeat(200)) → ""
 */
function cutSubtitle(text: string): string {
  const cut = cutAtWord(text, SUBTITLE_MAX);
  if (cut === text) return cut;                       // fits whole: nothing to cut
  const room = text.slice(0, SUBTITLE_MAX - 1);       // the same room the helper cut inside
  const lastSpace = room.search(/\s\S*$/);
  if (lastSpace > SUBTITLE_MAX / 2) return cut;       // the helper's real word boundary — even with its comma dropped
  const whole = room.slice(0, Math.max(lastSpace, 0)).replace(/[\s,;:.–—-]+$/, "");
  return whole ? `${whole}…` : "";                    // sliced run: partial word goes; unless it was the first word
}

/**
 * tiles: cover cards, up to 8 (items, also `tiles`). Each needs a title; an image must be https and an icon one of the
 * icon names (otherwise that field is left off and the tile stays).
 *   {type: "tiles", items: [{title: "Kyoto", image: "javascript:x", icon: "nope", run: "Plan Kyoto"}, {subtitle: "no title"}]}
 *   → {type: "tiles", items: [{title: "Kyoto", run: "Plan Kyoto"}]}
 * A tile whose ask or run is a command or an @-reference ({title: "B", ask: "/reset"}) is dropped, noted NO_SEND.
 * An item may carry `info` (and `info_title`): the blocks its ⓘ opens, read by readItemInfo.
 * Dropped: no item with a title.
 */
export function readTiles(raw: any, here: Trail, depth: number, readChild: ReadChild): TilesBlock | null {
  const list = firstList([raw.items, raw.tiles]);
  if (!list) return here.drop("tiles needs items");
  const items: TileItem[] = [];
  list.forEach((item, i) => {
    const tile = readTile(item);
    if (!tile) {
      here.at("items").at(i).drop("tile has no title");
      return;
    }
    if (actsBeforeTheModel(tile.ask) || actsBeforeTheModel(tile.run)) {
      here.at("items").at(i).drop(NO_SEND);
      return;
    }
    const facts = readFacts(item, here.at("items").at(i).at("facts"));
    items.push({ ...tile, ...(facts && { facts }), ...readItemInfo(item, here.at("items").at(i), depth, readChild) });
  });
  if (!items.length) return here.drop("tiles has no item with a title");
  return { type: "tiles", items: onePick(keepFirst(items, MAX_TILES, here, "tiles")) };
}

/**
 * Whether these tiles are options to weigh: any of them has a figure, facts or a badge, or is the pick. The whole
 * block is then drawn as option cards, so its cards match.
 *   [{title: "Lonavala", value: "2 h"}, {title: "Mahabaleshwar"}] → true;  [{title: "Kyoto", image: "…"}] → false
 */
export function hasOptionCards(items: TileItem[]): boolean {
  return items.some((t) => t.value !== undefined || t.badge !== undefined || t.pick === true || !!t.facts?.length);
}

/** One recommendation per block: the first tile with `pick` keeps it, any later one loses it.
 *    picks on tiles 1 and 3 → only tile 1 is the pick */
function onePick(items: TileItem[]): TileItem[] {
  let picked = false;
  return items.map((tile) => {
    if (!tile.pick) return tile;
    if (!picked) {
      picked = true;
      return tile;
    }
    const { pick: _dropped, ...rest } = tile;
    return rest;
  });
}

/**
 * The figure an option card shows large: a number, or text of at most VALUE_MAX characters. Longer text is not a
 * figure (undefined), and the caller reads it as part of the subtitle.
 *   "₹4,200" → "₹4,200";  4.6 → "4.6";  "A calm hill station with a lake" → undefined
 */
function figureOf(value: unknown): string | undefined {
  const text = textOrNumber(value, Infinity);
  return text !== undefined && text.length <= VALUE_MAX ? text : undefined;
}

/**
 * An option card's facts, at most three: each a label and a value, written {label, value} (also {name, value},
 * {label, text}) or as a pair. A fact missing either half is left out, with a note.
 *   {facts: [{label: "Drive", value: "2 h"}, ["Stay", "Cottage"], {label: "No value"}]}
 *   → [{label: "Drive", value: "2 h"}, {label: "Stay", value: "Cottage"}]
 */
function readFacts(item: any, here: Trail): TileFact[] | undefined {
  if (!item || typeof item !== "object" || !Array.isArray(item.facts)) return undefined;
  const facts: TileFact[] = [];
  item.facts.forEach((raw: any, i: number) => {
    const pair = Array.isArray(raw);
    const label = pair ? str(raw[0], FACT_LABEL_MAX) : str(raw?.label, FACT_LABEL_MAX) ?? str(raw?.name, FACT_LABEL_MAX);
    const value = pair
      ? textOrNumber(raw[1], FACT_VALUE_MAX)
      : textOrNumber(raw?.value, FACT_VALUE_MAX) ?? textOrNumber(raw?.text, FACT_VALUE_MAX);
    if (label === undefined || value === undefined) {
      here.at(i).drop("fact needs a label and a value");
      return;
    }
    facts.push({ label, value });
  });
  if (!facts.length) return undefined;
  return keepFirst(facts, MAX_FACTS, here, "facts");
}

/**
 * One tile, or null when no field can be its title. The first of TITLE_FIELDS is the title; the rest of its text
 * (MORE_FIELDS, minus the one used as the title) goes under it, joined with " · ". A short `value` is the card's
 * figure (figureOf) and is not said again under the title; a long one is words, joined in as before.
 *   {label: "Right now", value: "24°C", note: "0 mm rain"} → {title: "Right now", value: "24°C", subtitle: "0 mm rain"}
 *   {title: "Lonavala", value: "Lakes, forts and a long ridge walk"} → {title: "Lonavala", subtitle: "Lakes, forts…"}
 *   {subtitle: "no title"} → null
 */
function readTile(item: any): TileItem | null {
  if (!item || typeof item !== "object") return null;
  const titleField = TITLE_FIELDS.find((f) => str(item[f]) !== undefined);
  if (!titleField) return null;
  const value = figureOf(item.value);
  const more: string[] = [];
  for (const f of MORE_FIELDS) {
    if (f === "value" && value !== undefined) continue;  // drawn large as the figure, not said twice
    // No per-field cut: the joined subtitle gets the one word-safe cut below (cutSubtitle), so a reason longer
    // than the cap ends in "…" at a word boundary — whole words only, never a slice of one.
    const text = textOrNumber(item[f], Infinity);
    if (f !== titleField && text !== undefined) more.push(text);
  }
  const subtitle = more.length ? cutSubtitle(more.join(" · ")) || undefined : undefined;
  return clean({
    title: str(item[titleField], 40)!, subtitle, image: https(item.image), icon: icon(item.icon),
    ask: str(item.ask, 300), run: str(item.run, 300),
    value, valueLabel: value === undefined ? undefined : str(item.value_label, VALUE_LABEL_MAX),
    badge: badgeOf(item.badge), pick: item.pick === true ? true : undefined,
  });
}

/** A badge is a word or two on a chip; a longer one is cut between words.
 *    "My pick" → "My pick";  "The very best one of them all" → "The very best…" */
function badgeOf(value: unknown): string | undefined {
  const text = str(value, 80);
  return text === undefined ? undefined : cutAtWord(text, BADGE_MAX);
}
