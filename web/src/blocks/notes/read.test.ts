// A good input, a sloppy one written the way models write, and broken ones that are dropped with a note saying why.
import { describe, expect, it } from "vitest";
import { readBlocksNoted } from "../../core/readBlocks";
import { cutProse, paragraphsOf, withMarks, withoutNumbers } from "./read";

const one = (block: unknown) => readBlocksNoted([block]);
const notes = { type: "notes", title: "First principles", intro: "Most people copy.", sections: [
  { title: "Copying", text: "It is fast.\n\nIt hides the reasons.", rule: "Check the reasons." },
  { title: "Reasoning", text: "Start from facts.", children: [{ type: "callout", text: "Facts first." }] }] };

describe("notes", () => {
  it("reads a cover: a line under the title and one picture, and takes nothing else for the picture", () => {
    const picture = { type: "image", url: "https://x.example/a.jpg" };
    const good = one({ ...notes, by: "A short guide", cover: picture });
    expect(good.dropped).toEqual([]);
    expect((good.blocks[0] as any).by).toBe("A short guide");
    expect((good.blocks[0] as any).cover.type).toBe("image");
    const wrong = one({ ...notes, cover: { type: "callout", text: "Not a picture." } });
    expect((wrong.blocks[0] as any).cover).toBeUndefined();
    expect(wrong.dropped.map((d) => d.why)).toContain("a cover is an image or a drawing");
    expect((one({ ...notes, cover: [picture] }).blocks[0] as any).cover).toBeUndefined();
  });

  it("reads a note: prose as paragraphs, a rule, and a figure read as any block is", () => {
    const r = one(notes);
    expect(r.dropped).toEqual([]);
    const block = r.blocks[0] as any;
    expect(block.title).toBe("First principles");
    expect(block.intro).toBe("Most people copy.");
    expect(block.sections[0]).toEqual({ title: "Copying", paragraphs: ["It is fast.", "It hides the reasons."], rule: "Check the reasons." });
    expect(block.sections[1].paragraphs).toEqual(["Start from facts."]);
    expect(block.sections[1].figures[0].type).toBe("callout");
  });

  it("takes the other names models write: heading, body, lead, figure", () => {
    const r = one({ type: "notes", heading: "A note", lead: "An opening.", sections: [
      { heading: "One", body: "First." }, { title: "Two", text: "Second.", figure: { type: "callout", text: "Seen." } }] });
    expect(r.dropped).toEqual([]);
    const block = r.blocks[0] as any;
    expect(block.title).toBe("A note");
    expect(block.intro).toBe("An opening.");
    expect(block.sections.map((section: any) => section.title)).toEqual(["One", "Two"]);
    expect(block.sections[1].figures[0].type).toBe("callout");
  });

  it("splits prose at blank lines and joins the lines inside a paragraph", () => {
    expect(paragraphsOf("One.\n\nTwo\nstill two.")).toEqual(["One.", "Two still two."]);
    expect(paragraphsOf("  ")).toEqual([]);
    expect(paragraphsOf(Array.from({ length: 9 }, (_, i) => `P${i}`).join("\n\n")).length).toBe(6);
  });

  it("cuts long prose between words and never drops the section for it", () => {
    const long = one({ ...notes, sections: [{ title: "Long", text: "word ".repeat(600) }, notes.sections[1]] });
    expect(long.dropped).toEqual([]);
    const text = (long.blocks[0] as any).sections[0].paragraphs.join(" ");
    expect(text.length).toBeLessThanOrEqual(1400);
    expect(text.endsWith("…")).toBe(true);
  });

  it("keeps three figures a section, and never a story or another note", () => {
    const figures = ["A", "B", "C", "D"].map((text) => ({ type: "callout", text }));
    const four = one({ ...notes, sections: [notes.sections[0], { title: "Two", text: "T.", children: figures }] });
    expect(four.dropped).toEqual([{ path: "0.sections.1", why: "kept the first 3 children of 4" }]);
    expect((four.blocks[0] as any).sections[1].figures.map((figure: any) => figure.text)).toEqual(["A", "B", "C"]);
    const inside = one({ ...notes, sections: [notes.sections[0], { title: "Two", text: "T.", children: [notes] }] });
    expect(inside.dropped).toEqual([{ path: "0.sections.1.children.0", why: "a figure can't be a story or notes" }]);
    expect((inside.blocks[0] as any).sections[1].figures).toBeUndefined();
  });

  it("drops what it can't draw, each with a note", () => {
    expect(one({ ...notes, title: " " }).dropped).toEqual([{ path: "0", why: "notes needs a title" }]);
    expect(one({ ...notes, sections: [notes.sections[0]] }).dropped).toEqual([{ path: "0", why: "notes needs at least 2 sections" }]);
    const r = one({ ...notes, sections: [...notes.sections, { text: "No title." }, { title: "No prose" }] });
    expect(r.blocks.length).toBe(1);
    expect(r.dropped).toEqual([
      { path: "0.sections.2", why: "a section needs a title" },
      { path: "0.sections.3", why: "a section needs text" },
    ]);
    const many = one({ ...notes, sections: Array.from({ length: 10 }, (_, i) => ({ title: `S${i}`, text: "T." })) });
    expect((many.blocks[0] as any).sections.length).toBe(8);
  });
});

describe("notes: what a review found", () => {
  it("takes a title written as a number", () => {
    const years = { type: "notes", title: 1984, sections: [{ title: 1939, text: "It began." }, { title: 1945, text: "It ended." }] };
    const { blocks, dropped } = one(years);
    expect(dropped).toEqual([]);
    expect(blocks[0]).toMatchObject({ title: "1984", sections: [{ title: "1939" }, { title: "1945" }] });
  });

  it("keeps the words of a seventh paragraph and on, in the sixth", () => {
    const eight = ["One.", "Two.", "Three.", "Four.", "Five.", "Six.", "Seven.", "Eight."].join("\n\n");
    expect(paragraphsOf(eight)).toEqual(["One.", "Two.", "Three.", "Four.", "Five.", "Six. Seven. Eight."]);
  });

  it("leaves no lone stars when a cut lands inside bold", () => {
    expect(cutProse("a **bold** word", 100)).toBe("a **bold** word");
    const cut = cutProse("so it is that **compound interest wins every single time** over the years", 40);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toContain("**");
    expect(cut.startsWith("so it is that compound interest")).toBe(true);
    // A cut after the bold has closed keeps it.
    expect(cutProse("a **bold** word and then a good many more words after it", 30)).toContain("**bold**");
  });

  it("reads a look by any of its names, and leaves out one it does not know, noted", () => {
    expect((one({ ...notes, look: "Cloth Book" }).blocks[0] as { look?: string }).look).toBe("cloth");
    expect("look" in one(notes).blocks[0]).toBe(false);
    const odd = one({ ...notes, look: "sepia" });
    expect("look" in odd.blocks[0]).toBe(false);
    expect(odd.dropped).toEqual([{ path: "0.look", why: "no such look; left plain" }]);
  });
});

describe("notes: what the samples of 25 December found", () => {
  it("reads a web page's code for a mark as the mark", () => {
    expect(withMarks("&ldquo;We came in peace&rdquo; &mdash; R&amp;D")).toBe("“We came in peace” — R&D");
    expect(withMarks("R&D; and &unknown; stay")).toBe("R&D; and &unknown; stay");
    expect(cutProse("a stray ** and &ldquo;words&rdquo;", 100)).toBe("a stray ** and “words”");
  });
  it("leaves out a title's own number only when all of them count the chapters", () => {
    expect(withoutNumbers(["1. Two pumps", "2) One trip"])).toEqual(["Two pumps", "One trip"]);
    expect(withoutNumbers(["1. First", "Second"])).toEqual(["1. First", "Second"]);
    expect(withoutNumbers(["1984", "1985"])).toEqual(["1984", "1985"]);
    expect(withoutNumbers(["3. Third", "4. Fourth"])).toEqual(["3. Third", "4. Fourth"]);
  });
});
