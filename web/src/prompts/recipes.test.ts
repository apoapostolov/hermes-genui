// A prompt's blanks, its text filled in, and a saved prompt read as a recipe: the title from its first line, the
// blocks from its words.
import { describe, expect, it } from "vitest";
import shipped from "../../../core/prompts/templates.json";
import {
  BLOCK_NAMES, blanks, detectBlocks, fillIn, fillKeepingBlanks, savedRecipe, titleOf, toRecipe,
} from "./recipes";

const DIWALI = `Make a genui board of my [Diwali] shopping.
- A checklist of gifts by person.
- A progress bar of spend against a [₹40,000] budget.
- Tiles with photo ideas for the 3 people still left.`;

describe("recipes", () => {
  it("finds each blank once, in text order", () => {
    expect(blanks("a [3]-day trip to [Goa]; [3] stops, [Goa] beach")).toEqual(["3", "Goa"]);
    expect(blanks("no blanks [\n]")).toEqual([]);
  });

  it("fills the blanks, dropping the brackets, and falls back to the blank's own word", () => {
    expect(fillIn("a [3]-day trip to [Goa]", { 3: "5", Goa: "  " })).toBe("a 5-day trip to Goa");
  });

  it("keeps the brackets around the values for a saved copy", () => {
    expect(fillKeepingBlanks("a [3]-day trip to [Goa]", { Goa: "Leh [Ladakh]" })).toBe("a [3]-day trip to [Leh Ladakh]");
  });

  it("titles a saved prompt from its first line, 48 characters at most", () => {
    expect(titleOf(DIWALI)).toBe("My Diwali shopping");
    expect(titleOf("Compare Zerodha, Groww and Upstox as a genui board.\n- A table")).toBe(
      "Compare Zerodha, Groww and Upstox");
    expect(titleOf("draw a genui board for")).toBe("Draw a genui board for");
    const long = titleOf("x".repeat(60));
    expect(long).toBe(`X${"x".repeat(47)}…`);
  });

  it("finds the blocks a saved prompt mentions, in the order it mentions them, at a word's start", () => {
    expect(detectBlocks(DIWALI)).toEqual(["checklist", "progress", "tiles"]);
    expect(detectBlocks("A workflow with no blocks")).toEqual([]);
    expect(savedRecipe(DIWALI, 0)).toMatchObject({ glyph: "✦", fields: {}, title: "My Diwali shopping" });
  });

  it("finds the newer blocks, but not in words that only look like them", () => {
    expect(detectBlocks("A talk of [6] slides with a bar race, a drawing and a video")).toEqual([
      "story", "motion", "drawing", "video"]);
    expect(detectBlocks("Notes set like a book. An option card per choice, a gauge, a funnel, a Pareto chart")).toEqual([
      "notes", "options", "gauge", "funnel", "pareto"]);
    expect(detectBlocks("Sliders for the rate")).toEqual(["calculator"]);
    expect(detectBlocks("Draw a genui board to book a hotel for race day")).toEqual([]);
  });

  it("reads an older backend's {text, kind} like a saved prompt and drops entries without text", () => {
    expect(toRecipe({ text: "Plan a [3]-day trip as a timeline", kind: "timeline" }, 2)).toMatchObject({
      id: "recipe-2", title: "Plan a 3-day trip as a timeline", blocks: ["tabs"], fields: {},
    });
    expect(toRecipe({ title: "No text" }, 0)).toBeNull();
    expect(toRecipe(null, 0)).toBeNull();
  });

  it("names every block the shipped recipes use", () => {
    expect(shipped).toHaveLength(15);
    for (const r of shipped) {
      expect(r.blocks.every((b) => b in BLOCK_NAMES)).toBe(true);
      expect(toRecipe(r, 0)).toEqual(r);
    }
  });

  it("a blank named like a built-in property is just a word, never the property", () => {
    expect(fillIn("Explain [constructor] and [toString]", {})).toBe("Explain constructor and toString");
    expect(fillKeepingBlanks("Explain [constructor]", {})).toBe("Explain [constructor]");
    expect(fillIn("Explain [constructor]", { constructor: "closures" })).toBe("Explain closures");
  });

  it("a saved prompt that is only brackets gets the plain title, not a crash", () => {
    expect(titleOf("[ ]")).toBe("");
    expect(titleOf("[]")).toBe("");
    expect(savedRecipe("[ ]", 0).title).toBe("Prompt");
  });
});
