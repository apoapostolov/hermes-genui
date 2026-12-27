// A good input, a sloppy one written the way models write, and broken ones that are dropped with a note saying why.
import { describe, expect, it } from "vitest";
import { readBlocksNoted } from "../../core/readBlocks";
import { NO_SEND } from "../../core/fields";
import { kindOf, placeOf, plainNumber } from "./read";

const one = (block: unknown) => readBlocksNoted([block]);
const slidesOf = (block: unknown) => (one(block).blocks[0] as any).slides;

describe("story", () => {
  it("keeps each slide's words, picture and button", () => {
    const r = one({ type: "story", title: "Rooftop solar", slides: [
      { title: "Sunlight is the only fuel", text: "A roof turns daylight into power.", kind: "icon", icon: "sun" },
      { title: "A smaller bill", kind: "figure", value: 20000, unit: "₹", label: "saved a year" },
      { title: "Paid back in year 6", kind: "line", data: [0, 40000, 80000, 120000], x: ["0", "2", "4", "6"], unit: "₹", highlight: "4" },
      { title: "Where it goes", kind: "flow", stops: ["Sun", { label: "Panel", icon: "sun" }, "Home"] },
      { title: "Kyoto", kind: "photo", image: "https://x.example/k.jpg", caption: "Fushimi Inari" },
      { title: "Ten years on", kind: "bars", items: [{ label: "Paid", value: 120000 }, { label: "Saved", value: 200000 }],
        unit: "₹", highlight: "Saved", button: { label: "Plan my roof", run: "Plan rooftop solar for my house" } },
    ] });
    expect(r.dropped).toEqual([]);
    expect(r.blocks).toEqual([{ type: "story", title: "Rooftop solar", slides: [
      { title: "Sunlight is the only fuel", text: "A roof turns daylight into power.", picture: { kind: "icon", icon: "sun" } },
      { title: "A smaller bill", picture: { kind: "figure", value: 20000, unit: "₹", label: "saved a year" } },
      { title: "Paid back in year 6", picture: { kind: "line", data: [0, 40000, 80000, 120000], x: ["0", "2", "4", "6"], unit: "₹", highlight: 2 } },
      { title: "Where it goes", picture: { kind: "flow", stops: [{ label: "Sun" }, { label: "Panel", icon: "sun" }, { label: "Home" }] } },
      { title: "Kyoto", picture: { kind: "photo", image: "https://x.example/k.jpg", caption: "Fushimi Inari" } },
      { title: "Ten years on", picture: { kind: "bars", items: [{ label: "Paid", value: 120000 }, { label: "Saved", value: 200000 }], unit: "₹", highlight: 1 },
        button: { label: "Plan my roof", run: "Plan rooftop solar for my house" } },
    ] }]);
  });

  it("reads the kind from the fields, and the names models guess", () => {
    expect(slidesOf({ type: "story", items: [
      { headline: "A figure", body: "Counted.", value: 4.5, unit: "kW" },
      { heading: "Bars", bars: [{ name: "A", value: 1 }, { label: "B", value: 2 }] },
      { title: "A line", points: [1, 2, 3], x: [2021, 2022, 2023], highlight: 2022 },
      { title: "A flow", show: "Flow", nodes: [{ name: "In" }, "Out"] },
      { title: "Words only" },
    ] })).toEqual([
      { title: "A figure", text: "Counted.", picture: { kind: "figure", value: 4.5, unit: "kW" } },
      { title: "Bars", picture: { kind: "bars", items: [{ label: "A", value: 1 }, { label: "B", value: 2 }] } },
      { title: "A line", picture: { kind: "line", data: [1, 2, 3], x: ["2021", "2022", "2023"], highlight: 1 } },
      { title: "A flow", picture: { kind: "flow", stops: [{ label: "In" }, { label: "Out" }] } },
      { title: "Words only" },
    ]);
  });

  it("leaves out a picture or a button it cannot draw, keeps the slide's words, and says why", () => {
    const r = one({ type: "story", slides: [
      { title: "No number", kind: "figure", value: "lots" },
      { title: "One bar", kind: "bars", items: [{ label: "A", value: 1 }, { label: "B", value: -1 }] },
      { title: "Short line", kind: "line", data: [1, "2", 3] },
      { title: "One stop", kind: "flow", stops: ["Sun"] },
      { title: "Plain http", kind: "photo", image: "http://x.example/a.jpg" },
      { title: "A photo by another name", kind: "photo", url: "https://x.example/a.jpg" },
      { title: "No such icon", kind: "icon", icon: "rocket" },
      { title: "No such kind", kind: "video", button: { label: "Go", run: "/reset" } },
    ] });
    expect((r.blocks[0] as any).slides).toEqual([
      { title: "No number" }, { title: "One bar" }, { title: "Short line" }, { title: "One stop" }, { title: "Plain http" },
      { title: "A photo by another name" }, { title: "No such icon" }, { title: "No such kind" },
    ]);
    expect(r.dropped).toEqual([
      { path: "0.slides.0", why: "figure needs value: a number" },
      { path: "0.slides.1", why: "bars needs at least 2 items with a label and a value of 0 or more" },
      { path: "0.slides.2", why: "line needs data: at least 3 numbers" },
      { path: "0.slides.3", why: "flow needs at least 2 stops" },
      { path: "0.slides.4", why: "photo needs an https image" },
      { path: "0.slides.5", why: "photo needs an https image" },
      { path: "0.slides.6", why: "icon needs one of the icon names" },
      { path: "0.slides.7", why: 'no picture of kind "video": it is one of figure, bars, line, flow, photo, icon' },
      { path: "0.slides.7.button", why: NO_SEND },
    ]);
  });

  it("drops the labels of a line when there is not one for every number", () => {
    const [slide] = slidesOf({ type: "story", slides: [
      { title: "A line", data: [1, 2, 3], x: ["a", "b"], highlight: "b" }, { title: "Next" },
    ] });
    expect(slide.picture).toEqual({ kind: "line", data: [1, 2, 3] });
  });

  it("finds the marked point by its whole label, and draws the label shorter", () => {
    const [slide] = slidesOf({ type: "story", slides: [
      { title: "A line", data: [1, 2, 3], x: ["January 2024 start", "February 2024 mid", "March 2024 end"], highlight: "February 2024 mid" },
      { title: "Next" },
    ] });
    expect(slide.picture.highlight).toBe(1);
    expect(slide.picture.x).toEqual(["January 2024…", "February 2024…", "March 2024 end"]);
  });

  it("keeps the blocks a slide holds, in place of a picture", () => {
    const chart = { type: "chart", kind: "bar", x: ["A", "B"], series: [{ name: "S", data: [1, 2] }] };
    const r = one({ type: "story", transition: "Fade", slides: [
      { title: "With a chart", text: "Words on top.", children: [chart], kind: "figure", value: 4 },
      { title: "Written as blocks", blocks: [{ type: "text", text: "Hello" }] },
      { title: "Nothing it can draw", children: [{ type: "nope" }], value: 7 },
    ] });
    const [first, second, third] = (r.blocks[0] as any).slides;
    expect((r.blocks[0] as any).transition).toBe("fade");
    expect(first.children.map((b: any) => b.type)).toEqual(["chart"]);
    expect(first.picture).toBeUndefined();
    expect(first.text).toBe("Words on top.");
    expect(second.children).toEqual([{ type: "text", text: "Hello" }]);
    // No block left to draw: the slide falls back to the picture its fields give.
    expect(third).toEqual({ title: "Nothing it can draw", picture: { kind: "figure", value: 7 } });
    expect(r.dropped).toEqual([{ path: "0.slides.2.children.0", why: 'unknown type "nope"' }]);
  });

  it("holds at most two blocks on a slide, and no story inside a story", () => {
    const text = (words: string) => ({ type: "text", text: words });
    const inner = { type: "story", slides: [{ title: "A" }, { title: "B" }] };
    const r = one({ type: "story", slides: [
      { title: "Three", children: [text("one"), text("two"), text("three")] },
      { title: "A story inside", children: [inner, text("kept")] },
    ] });
    const [three, nested] = (r.blocks[0] as any).slides;
    expect(three.children.length).toBe(2);
    expect(nested.children).toEqual([{ type: "text", text: "kept" }]);
    expect(r.dropped).toEqual([
      { path: "0.slides.0", why: "kept the first 2 children of 3" },
      { path: "0.slides.1.children.0", why: "a story can't sit inside a story" },
    ]);
  });

  it("moves its slides sideways unless it names a fade or a zoom", () => {
    const two = [{ title: "A" }, { title: "B" }];
    expect((one({ type: "story", slides: two }).blocks[0] as any).transition).toBeUndefined();
    expect((one({ type: "story", transition: "slide", slides: two }).blocks[0] as any).transition).toBeUndefined();
    expect((one({ type: "story", transition: "spin", slides: two }).blocks[0] as any).transition).toBeUndefined();
    expect((one({ type: "story", transition: "zoom", slides: two }).blocks[0] as any).transition).toBe("zoom");
  });

  it("takes no number a picture cannot draw", () => {
    const r = one({ type: "story", slides: [
      { title: "Too big", kind: "figure", value: 1e308 },
      { title: "A line that overflows", kind: "line", data: [-1e308, 1e308, 0] },
      { title: "Fine", kind: "figure", value: -4.5 },
    ] });
    expect((r.blocks[0] as any).slides).toEqual([
      { title: "Too big" }, { title: "A line that overflows" }, { title: "Fine", picture: { kind: "figure", value: -4.5 } },
    ]);
    expect(plainNumber(1e15)).toBe(1e15);
    expect(plainNumber(NaN)).toBeNull();
    expect(plainNumber("20000")).toBeNull();
  });

  it("cuts long words between words", () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
    const [slide] = slidesOf({ type: "story", slides: [{ title: words(20), text: words(40) }, { title: "Next" }] });
    expect(slide.title.length).toBeLessThanOrEqual(70);
    expect(slide.title).toMatch(/ word\d+…$/);
    expect(slide.text.length).toBeLessThanOrEqual(180);
    expect(slide.text).toMatch(/ word\d+…$/);
  });

  it("drops a slide without a title, a story of fewer than 2 slides, and slides past the 12th", () => {
    const r = one({ type: "story", slides: [{ text: "no title" }, { title: "Only one" }] });
    expect(r.blocks).toEqual([]);
    expect(r.dropped).toEqual([
      { path: "0.slides.0", why: "slide needs a title" },
      { path: "0", why: "story needs at least 2 slides" },
    ]);
    const many = Array.from({ length: 14 }, (_, i) => ({ title: `Slide ${i}` }));
    expect(slidesOf({ type: "story", slides: many }).length).toBe(12);
    expect(slidesOf({ type: "story", slides: [{ title: "A" }, { title: "B", items: Array.from({ length: 9 }, (_, i) => ({ label: `b${i}`, value: i })) }] })[1]
      .picture.items.length).toBe(6);
  });
});

describe("a story's opening slide and its points", () => {
  const opened = (more: object, first: object = { title: "A chart", value: 3 }) =>
    slidesOf({ type: "story", slides: [first, { title: "B" }], ...more });

  it("makes the opening slide from the title and the line under it", () => {
    expect(opened({ title: "Rooftop solar: is it worth it?", by: "Family budget" })[0])
      .toEqual({ title: "Rooftop solar", text: "is it worth it?", by: "Family budget", cover: true });
    expect(opened({ title: "Q3 review · leadership" })[0]).toEqual({ title: "Q3 review", text: "leadership", cover: true });
    expect(opened({ title: "One title" })[0]).toEqual({ title: "One title", cover: true });
    // No title, nothing to make one from; and a story that opens with words has its own.
    expect(opened({})[0].cover).toBeUndefined();
    const own = opened({ title: "The story", by: "Me" }, { title: "Opening words" });
    expect(own.length).toBe(2);
    expect(own[0]).toEqual({ title: "Opening words", by: "Me" });
  });

  it("reads points as lines, or as a head and what explains it", () => {
    const [slide] = slidesOf({ type: "story", slides: [{ title: "Why", points: [
      "Panels cost half", "Pune: opens in March", { title: "Bills", text: "rise 6% a year" }, "At 10:30 we meet", 7, "", "Five", "Six", "Seven",
    ] }, { title: "B" }] });
    expect(slide.points).toEqual([{ head: "Panels cost half" }, { head: "Pune", detail: "opens in March" }, { head: "Bills", detail: "rise 6% a year" },
      { head: "At 10:30 we meet" }, { head: "Five" }, { head: "Six" }]);
  });

  it("still takes points that are numbers for a line", () => {
    const [slide] = slidesOf({ type: "story", slides: [{ title: "A line", points: [1, 2, 3] }, { title: "B" }] });
    expect(slide).toEqual({ title: "A line", picture: { kind: "line", data: [1, 2, 3] } });
  });

  it("keeps a theme and a layout it knows, and leaves out others without a word", () => {
    const r = one({ type: "story", theme: "Dark", slides: [{ title: "A", layout: "statement" }, { title: "B", layout: "grid" }] });
    expect(r.dropped).toEqual([]);
    expect(r.blocks[0]).toEqual({ type: "story", theme: "ink", slides: [{ title: "A", layout: "statement" }, { title: "B" }] });
  });
});

describe("a slide's kind", () => {
  it("is the one it names, else the one its fields give away", () => {
    expect(kindOf({ kind: "Bars" })).toBe("bars");
    expect(kindOf({ show: " figure " })).toBe("figure");
    expect(kindOf({ value: 4 })).toBe("figure");
    expect(kindOf({ items: [] })).toBe("bars");
    expect(kindOf({ data: [1, 2, 3] })).toBe("line");
    expect(kindOf({ stops: [] })).toBe("flow");
    expect(kindOf({ image: "https://a/x.jpg" })).toBe("photo");
    expect(kindOf({ icon: "sun" })).toBe("icon");
    expect(kindOf({ title: "Hi" })).toBeUndefined();
  });
});

describe("the marked bar or point", () => {
  it("is the label written, whatever its case, or none", () => {
    expect(placeOf("saved", ["Paid", "Saved"])).toBe(1);
    expect(placeOf(6, ["0", "2", "4", "6"])).toBe(3);
    expect(placeOf("Rent", ["Paid", "Saved"])).toBeUndefined();
    expect(placeOf(undefined, ["Paid"])).toBeUndefined();
  });
});
