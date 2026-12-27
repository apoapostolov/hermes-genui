import { describe, expect, it } from "vitest";
import { readBlocks } from "../../core/readBlocks";
import { figureUnits, fittedTo, isBeside, timelineSet, layoutOf, pixelOf, pointsOf, roomOf, unitOf } from "./layouts";
import type { StoryBlock } from "./read";
import { firstTheme, isFlooded, themeOf } from "./themes";

const chart = { type: "chart", kind: "line", x: ["a", "b", "c"], series: [{ name: "S", data: [1, 2, 3] }] };
const kpis = { type: "kpis", items: [{ label: "A", value: 1 }, { label: "B", value: 2 }] };
const table = { type: "table", columns: ["A", "B"], rows: [["1", "2"]] };
const story = (slides: object[], more = {}) => readBlocks([{ type: "story", slides, ...more }])[0] as StoryBlock;
const layoutsOf = (slides: object[]) => {
  const read = story(slides).slides;
  return read.map((slide, i) => layoutOf(slide, i, read.length));
};

describe("a slide's blocks", () => {
  const nodes = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `Step ${i}` }));
  const directions = (count: number, shape: "wide" | "tall") =>
    fittedTo(shape, readBlocks([{ type: "flow", direction: "down", nodes: nodes(count) }])).map((block) => (block as { direction: string }).direction);

  it("a flow written to run down runs across a wide slide, unless it is long", () => {
    expect(directions(4, "wide")).toEqual(["right"]);
    expect(directions(4, "tall")).toEqual(["down"]);
    expect(directions(7, "wide")).toEqual(["down"]);
  });

  it("a timeline is set by its stops, counted over all its groups", () => {
    const stops = (count: number) => Array.from({ length: count }, (_, i) => ({ time: `${i}`, title: `Stop ${i}` }));
    const timeline = (a: number, b: number) => readBlocks([{ type: "timeline", groups: [{ label: "A", items: stops(a) }, { label: "B", items: stops(b) }] }])[0];
    expect(timelineSet(timeline(1, 2))).toBe("one");
    expect(timelineSet(timeline(3, 3))).toBe("two");
    expect(timelineSet(timeline(3, 4))).toBe("crowded");
    expect(timelineSet(timeline(6, 6))).toBe("crowded");
    expect(timelineSet(timeline(9, 9))).toBe("packed");
    expect(timelineSet(readBlocks([table])[0])).toBeUndefined();
  });
});

describe("how a slide is laid out", () => {
  it("is decided from what is on it and where it stands", () => {
    expect(layoutsOf([
      { title: "Opening" },
      { title: "Part one" },
      { title: "A sentence that says what this part is about" },
      { title: "Short, with words", text: "So it is said large." },
      { title: "Icon", icon: "sun" },
      { title: "One number", value: 4 },
      { title: "Why", points: ["A", "B"] },
      { title: "Two charts", children: [chart, chart] },
      { title: "A chart", children: [chart] },
      { title: "A chart and tiles", children: [kpis, chart] },
      { title: "Closing" },
    ])).toEqual(["title", "section", "statement", "statement", "statement", "number", "points", "compare", "visual", "visual", "title"]);
  });

  it("follows the one asked for only when what is on the slide can be laid out so", () => {
    expect(layoutsOf([{ title: "A" }, { title: "Part", layout: "Statement" }, { title: "No figure", layout: "number" },
      { title: "Chart", layout: "points", children: [chart] }, { title: "B" }])).toEqual(["title", "statement", "section", "visual", "title"]);
  });

  it("puts the words beside a video, whatever its shape", () => {
    for (const ratio of [16 / 9, 9 / 16]) {
      const video = { type: "video", video: { site: "file", page: "https://x.example/a.mp4" }, ratio } as any;
      expect(isBeside({ title: "A", children: [video] })).toBe(true);
    }
  });

  it("puts the words beside a drawing and above a table", () => {
    const [, ...rest] = story([{ title: "A" }, { title: "c", children: [chart] }, { title: "t", children: [table] },
      { title: "two", children: [kpis, chart] }, { title: "t and points", points: ["x"], children: [table] }]).slides;
    expect(rest.map(isBeside)).toEqual([true, false, false, true]);
  });

  it("takes a short list of words as points, and leaves any other list a list", () => {
    const list = (items: object[]) => story([{ title: "A" }, { title: "L", children: [{ type: "list", items }] }]).slides[1];
    expect(pointsOf(list([{ title: "Fast" }, { title: "Cheap", subtitle: "half the cost" }]))).toEqual([{ head: "Fast" }, { head: "Cheap", detail: "half the cost" }]);
    expect(pointsOf(list([{ title: "Fast", value: "9" }]))).toEqual([]);
    expect(pointsOf(list(Array.from({ length: 7 }, (_, i) => ({ title: `Row ${i}` }))))).toEqual([]);
  });
});

describe("the sizes on a slide", () => {
  it("measures a slide in units of its own width", () => {
    expect(unitOf(1280, "wide")).toBeCloseTo(1.333, 2);
    expect(unitOf(390, "tall")).toBe(1);
    expect(unitOf(0, "wide")).toBe(0.75);
  });

  it("sets small blocks large and never a chart past what its labels bear", () => {
    const [line, tiles, rows] = readBlocks([chart, kpis, table]);
    expect(pixelOf(line, 2, "wide", false)).toBe(1.6);
    expect(pixelOf(tiles, 1.333, "wide", false)).toBe(2.53);
    expect(pixelOf(rows, 1.333, "wide", false)).toBe(1.73);
    expect(pixelOf(rows, 1.333, "wide", true)).toBe(1.47);
    expect(pixelOf(tiles, 1, "tall", false)).toBe(1.05);
  });

  it("gives a chart half the slide beside its words, less under them", () => {
    expect(roomOf(720, "wide", true, 1, false)).toBe(403);
    expect(roomOf(720, "wide", false, 1, false)).toBe(302);
    expect(roomOf(720, "wide", false, 2, false)).toBe(245);
    expect(roomOf(720, "tall", true, 1, false)).toBe(240);
  });

  it("sets a figure as large as its line allows", () => {
    expect(["62%", "₹18,600", "₹2,94,059 Cr", "1,234,567 visitors"].map((text) => figureUnits(text, "wide"))).toEqual([156, 132, 100, 72]);
    expect(figureUnits("62%", "tall")).toBe(86);
  });
});

describe("a story's theme", () => {
  it("is read by its name or another word for it", () => {
    expect([" Dark ", "ink", "book", "Keynote", "sepia", 7].map(themeOf)).toEqual(["ink", "ink", "paper", "signal", undefined, undefined]);
  });

  it("is the one asked for, else paper for a story told in words and plain for one told in numbers", () => {
    const words = [{ title: "A" }, { title: "B" }, { title: "C", children: [chart] }];
    expect(firstTheme(story(words, { theme: "signal" }))).toBe("signal");
    expect(firstTheme(story(words))).toBe("paper");
    expect(firstTheme(story([{ title: "A" }, { title: "B", value: 3 }, { title: "C", children: [chart] }]))).toBe("plain");
  });

  it("floods only signal's title, section and number slides", () => {
    expect(isFlooded("signal", "number")).toBe(true);
    expect(isFlooded("signal", "visual")).toBe(false);
    expect(isFlooded("ink", "title")).toBe(false);
  });
});

it("sets up to four flash cards beside the words and more of them under", () => {
  const cards = (count: number) => Array.from({ length: count }, (_, i) => ({ front: `Q${i}`, back: `A${i}` }));
  const slide = (count: number) => ({ title: "Myths", children: readBlocks([{ type: "flip", cards: cards(count) }]) });
  expect(isBeside(slide(4))).toBe(true);
  expect(isBeside(slide(8))).toBe(false);
});
