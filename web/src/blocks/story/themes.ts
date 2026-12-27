// The themes a story can be shown in: "plain" (the app's own tones), "ink" (dark, for a pitch), "paper" (warm, a serif,
// for a history or a lesson) and "signal" (its title and its big numbers on solid blue, for a talk). The slides are the
// same in all of them, so the reader changes one for another with a tap (ThemePicker.tsx). This file holds the names
// and who picks; themes.css holds the ink and the paper.
import type { StoryBlock, StorySlide } from "./read";
import type { Layout } from "./layouts";

export const THEMES = [
  { theme: "plain", name: "Plain" },
  { theme: "ink", name: "Ink" },
  { theme: "paper", name: "Paper" },
  { theme: "signal", name: "Signal" },
] as const;
export type Theme = (typeof THEMES)[number]["theme"];

// Other words models and people use for a theme.
const THEME_WORDS: Record<string, Theme> = {
  "light": "plain", "white": "plain", "default": "plain", "minimal": "plain", "report": "plain",
  "dark": "ink", "black": "ink", "night": "ink", "pitch": "ink",
  "serif": "paper", "warm": "paper", "book": "paper", "classic": "paper", "history": "paper",
  "bold": "signal", "blue": "signal", "keynote": "signal", "talk": "signal",
};

/** A theme by its name or another word for it, whatever its case; undefined for anything else.
 *    "ink" → "ink";  " Dark " → "ink";  "sepia", 7 → undefined */
export function themeOf(written: unknown): Theme | undefined {
  if (typeof written !== "string") return undefined;
  const word = written.trim().toLowerCase();
  const known = THEMES.find((one) => one.theme === word);
  if (known) return known.theme;
  if (Object.hasOwn(THEME_WORDS, word)) return THEME_WORDS[word];
  return undefined;
}

/** The blocks that show numbers. */
const NUMBER_BLOCKS = new Set(["chart", "kpis", "stat", "table", "progress", "motion", "heatmap", "calculator", "simulate"]);

/** Whether a slide shows numbers: a chart on it → true;  a big figure → true;  a drawing, or words only → false */
function showsNumbers(slide: StorySlide): boolean {
  if (slide.children) return slide.children.some((block) => NUMBER_BLOCKS.has(block.type));
  const kind = slide.picture?.kind;
  return kind === "figure" || kind === "bars" || kind === "line";
}

/** The theme a story starts in: the one it was written with, else paper for one that is mostly told in words and
 *  pictures, else plain. (Ink and signal are strong: they are never guessed.)
 *    {theme: "ink", ...} → "ink";  5 slides, 1 with a chart → "paper";  5 slides, 3 with charts → "plain" */
export function firstTheme(story: StoryBlock): Theme {
  if (story.theme) return story.theme;
  const told = story.slides.filter((slide) => !slide.cover);
  const counted = told.filter(showsNumbers).length;
  if (counted * 2 < told.length) return "paper";
  return "plain";
}

/** Whether a slide is set on the theme's solid colour: signal's title, section and number slides.
 *    ("signal", "number") → true;  ("signal", "visual") → false;  ("ink", "title") → false */
export function isFlooded(theme: Theme, layout: Layout): boolean {
  return theme === "signal" && (layout === "title" || layout === "section" || layout === "number");
}
