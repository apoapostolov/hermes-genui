// The looks a note can be printed in: "plain" (the card's own tones), "newspaper" (newsprint, a masthead, red labels),
// "cloth" (a hardback: coloured cloth and gold outside, cream paper inside) and "magazine" (a colour for each
// chapter). The words are the same in all of them, so the reader changes one for another with a tap (LookPicker.tsx)
// and nothing is written again. This file holds the names and the small sums; looks.css holds the ink and the paper.

/** Every look by its stored name. A cloth has four colours: "cloth" is the red one. */
export const LOOKS = ["newspaper", "cloth", "cloth-green", "cloth-blue", "cloth-plum", "magazine", "plain"] as const;
export type Look = (typeof LOOKS)[number];

/** The four choices the picker shows, with their names. */
export const FAMILIES = [
  { family: "newspaper", name: "Newspaper" },
  { family: "cloth", name: "Cloth book" },
  { family: "magazine", name: "Magazine" },
  { family: "plain", name: "Plain" },
] as const;
export type Family = (typeof FAMILIES)[number]["family"];

/** The cloth's colours, with the name a screen reader says. */
export const CLOTHS: { look: Look; name: string }[] = [
  { look: "cloth", name: "Red cloth" },
  { look: "cloth-green", name: "Green cloth" },
  { look: "cloth-blue", name: "Blue cloth" },
  { look: "cloth-plum", name: "Plum cloth" },
];

// Other words models and people use for a look. The same list as the Python side's LOOK_WORDS (blocks/notes.py).
const LOOK_WORDS: Record<string, Look> = {
  "news": "newspaper", "newsprint": "newspaper", "paper": "newspaper",
  "book": "cloth", "cloth-book": "cloth", "cloth-red": "cloth", "hardback": "cloth",
};

/** A look by its name or another word for it, whatever its case; undefined for anything else.
 *    "newspaper" → "newspaper";  " Cloth book " → "cloth";  "cloth_green" → "cloth-green";  "sepia", 7 → undefined */
export function lookOf(written: unknown): Look | undefined {
  if (typeof written !== "string") return undefined;
  const word = written.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if ((LOOKS as readonly string[]).includes(word)) return word as Look;
  if (Object.hasOwn(LOOK_WORDS, word)) return LOOK_WORDS[word];
  return undefined;
}

/** Which of the picker's four choices a look belongs to: "cloth-blue" → "cloth";  "magazine" → "magazine" */
export function familyOf(look: Look): Family {
  if (look.startsWith("cloth")) return "cloth";
  return look as Family;
}

/** A title that names two things with a dash between them, as its two halves; any other title is one half.
 *    "One per cent a day — Atomic Habits" → ["One per cent a day", "Atomic Habits"]
 *    "Copying" → ["Copying"];  "A — B — C" → ["A — B — C"] (which half is which is anyone's guess) */
export function halvesOf(title: string): string[] {
  const halves = title.split(/\s+[—–]\s+/);
  if (halves.length === 2 && halves[0] && halves[1]) return halves;
  return [title];
}

/** The line under the title, in the pieces its middle dots make: "The Margin · 25 December" → ["The Margin", "25 December"] */
export function piecesOf(by: string): string[] {
  return by.split(/\s*·\s*/).filter(Boolean);
}

// How large a cover's title is set, in px at the normal text size: the largest that fits, then smaller ones.
const TITLE_SIZES: Record<Family, number[]> = {
  newspaper: [47, 39, 32, 26], cloth: [40, 34, 29, 25], magazine: [52, 43, 35, 28], plain: [30],
};
// About how wide one letter is, as a share of the size (the newspaper's title is in capitals).
const LETTER_WIDTH: Record<Family, number> = { newspaper: 0.66, cloth: 0.54, magazine: 0.54, plain: 0.5 };
// The narrowest line a cover has (a 320px phone; the cloth's gold frame takes some), and the lines a title may take.
const TITLE_LINE: Record<Family, number> = { newspaper: 280, cloth: 210, magazine: 280, plain: 280 };
const TITLE_LINES = 4;

/** The size of a cover's title: the largest at which its longest word fits on a line and the whole fits in four.
 *    ("Four Books, One Front Page", "newspaper") → 47;  a title of 90 letters → the smallest, 26 */
export function titleSize(title: string, look: Look): number {
  const family = familyOf(look);
  const sizes = TITLE_SIZES[family];
  const longest = Math.max(...title.split(/\s+/).map((word) => word.length));
  for (const size of sizes) {
    const perLine = Math.floor(TITLE_LINE[family] / (size * LETTER_WIDTH[family]));
    if (longest <= perLine && linesOf(title, perLine) <= TITLE_LINES) return size;
  }
  return sizes[sizes.length - 1];
}

/** How many lines a title takes at so many letters a line, words kept whole: ("Four Books, One", 6) → 3 */
function linesOf(title: string, perLine: number): number {
  let lines = 1;
  let used = 0;
  for (const word of title.split(/\s+/)) {
    if (used > 0 && used + 1 + word.length > perLine) {
      lines += 1;
      used = word.length;
    } else {
      used += word.length + (used > 0 ? 1 : 0);
    }
  }
  return lines;
}

/** The longest opening paragraph a newspaper's front page carries; a longer one is on the page after it. */
export const LEAD_MAX = 300;
