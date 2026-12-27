// A good input, a sloppy one written the way models write, and broken ones that are dropped with a note saying why.
import { describe, expect, it } from "vitest";
import { readBlocksNoted } from "../../core/readBlocks";
import { itemsFor, kindOf } from "./read";

const one = (block: unknown) => readBlocksNoted([block]);
const race = { type: "motion", kind: "race", title: "Cups sold", unit: "cups", items: ["North", "South"],
  frames: [{ label: "Jan", values: [120, 90] }, { label: "Feb", values: [130, 150] }] };
const bubbles = { type: "motion", kind: "bubbles", x: { label: "Price", unit: "₹" }, y: "Rating", size: { label: "Cups a day" },
  items: ["North", "South"],
  frames: [{ label: 2023, values: [[120, 3.9, 200], [90, 4.2]] }, { label: 2024, values: [[130, 4.1, 260], null] }] };

describe("motion", () => {
  it("keeps a race as written", () => {
    const r = one(race);
    expect(r.dropped).toEqual([]);
    expect(r.blocks).toEqual([race]);
  });

  it("reads bubbles into readings, an axis from its name alone, and a year as a label", () => {
    const r = one(bubbles);
    expect(r.dropped).toEqual([]);
    expect(r.blocks).toEqual([{ type: "motion", kind: "bubbles", x: { label: "Price", unit: "₹" }, y: { label: "Rating" },
      size: { label: "Cups a day" }, items: ["North", "South"],
      frames: [{ label: "2023", values: [{ x: 120, y: 3.9, size: 200 }, { x: 90, y: 4.2 }] },
        { label: "2024", values: [{ x: 130, y: 4.1, size: 260 }, null] }] }]);
  });

  it("tells the kind from the values when it is not named", () => {
    expect(kindOf({ kind: "Race" })).toBe("race");
    expect(kindOf({ frames: [{ values: [null, [1, 2]] }] })).toBe("bubbles");
    expect(kindOf({ frames: [{ values: [null, 4] }] })).toBe("race");
    expect(kindOf({ frames: [] })).toBeUndefined();
    expect((one({ ...race, kind: undefined }).blocks[0] as any).kind).toBe("race");
  });

  it("takes a value it cannot read as no reading", () => {
    const r = one({ ...race, frames: [{ label: "Jan", values: [120, "?"] }, { label: "Feb", values: [-5, 1e308] }] });
    expect((r.blocks[0] as any).frames).toEqual([{ label: "Jan", values: [120, null] }, { label: "Feb", values: [null, null] }]);
    const b = one({ ...bubbles, x: { label: "Income", log: true },
      frames: [{ label: "A", values: [[0, 1], [5]] }, { label: "B", values: [[10, 1, -3], [1, 2, 3]] }] });
    expect((b.blocks[0] as any).frames).toEqual([{ label: "A", values: [null, null] },
      { label: "B", values: [{ x: 10, y: 1 }, { x: 1, y: 2, size: 3 }] }]);
  });

  it("drops a frame without a label or with too few values, and says why", () => {
    const r = one({ ...race, frames: [...race.frames, { values: [1, 2] }, { label: "Apr", values: [1] }] });
    expect((r.blocks[0] as any).frames.length).toBe(2);
    expect(r.dropped).toEqual([
      { path: "0.frames.2", why: "a frame needs a label" },
      { path: "0.frames.3", why: "a frame needs 2 values: one per item" },
    ]);
  });

  it("drops the block when it has nothing to play", () => {
    expect(one({ ...race, kind: "pie" }).dropped).toEqual([{ path: "0", why: "motion needs kind: lines, race, bubbles, donut or stack" }]);
    expect(one({ ...race, items: ["Only"] }).dropped).toEqual([{ path: "0", why: "motion needs items: 2-12 names" }]);
    expect(one({ ...race, items: ["North", 7] }).dropped).toEqual([{ path: "0", why: "motion needs items: 2-12 names" }]);
    expect(one({ ...race, frames: race.frames.slice(0, 1) }).dropped).toEqual([{ path: "0", why: "motion needs at least 2 frames" }]);
  });

  it("keeps the first 12 items and the first 40 frames", () => {
    const items = Array.from({ length: 14 }, (_, i) => `Item ${i + 1}`);
    const frames = Array.from({ length: 42 }, (_, i) => ({ label: `${2000 + i}`, values: items.map((_, k) => k + i) }));
    const r = one({ type: "motion", kind: "race", items, frames });
    const block = r.blocks[0] as any;
    expect(block.items.length).toBe(12);
    expect(block.frames.length).toBe(40);
    expect(block.frames[0].values.length).toBe(12);
    expect(r.dropped.map((d) => d.why)).toEqual(["kept the first 12 items of 14", "kept the first 40 frames of 42"]);
  });

  it("reads lines: a value may be below 0, one item is enough, and eight are kept", () => {
    const lines = { type: "motion", kind: "lines", title: "Profit", unit: "₹", items: ["Shop"],
      frames: [{ label: "Jan", values: [-40] }, { label: "Feb", values: ["?"] }, { label: "Mar", values: [25.5] }] };
    const r = one(lines);
    expect(r.dropped).toEqual([]);
    expect(r.blocks).toEqual([{ ...lines, frames: [{ label: "Jan", values: [-40] }, { label: "Feb", values: [null] }, { label: "Mar", values: [25.5] }] }]);

    const items = Array.from({ length: 10 }, (_, i) => `Line ${i + 1}`);
    const many = one({ type: "motion", kind: "lines", items, frames: [{ label: "a", values: items.map((_, k) => k) }, { label: "b", values: items.map((_, k) => -k) }] });
    expect((many.blocks[0] as any).items.length).toBe(8);
    expect(many.dropped.map((d) => d.why)).toEqual(["kept the first 8 items of 10"]);
    expect(one({ ...lines, items: [] }).dropped).toEqual([{ path: "0", why: "motion needs items: 1-8 names" }]);
  });

  it("knows how many items each kind takes", () => {
    expect(itemsFor("lines")).toEqual({ fewest: 1, most: 8 });
    expect(itemsFor("race")).toEqual({ fewest: 2, most: 12 });
    expect(itemsFor("bubbles")).toEqual({ fewest: 2, most: 12 });
    expect(itemsFor("donut")).toEqual({ fewest: 2, most: 8 });
    expect(itemsFor("stack")).toEqual({ fewest: 2, most: 8 });
  });

  it("reads a donut and stacked bars like a race: numbers of 0 or more, at most eight items", () => {
    for (const kind of ["donut", "stack"]) {
      const block = { type: "motion", kind, unit: "cups", items: ["North", "South"],
        frames: [{ label: "Jan", values: [120, -4] }, { label: "Feb", values: [130, 150] }] };
      const r = one(block);
      expect(r.dropped).toEqual([]);
      expect(r.blocks).toEqual([{ ...block, frames: [{ label: "Jan", values: [120, null] }, { label: "Feb", values: [130, 150] }] }]);
      expect(one({ ...block, items: ["Only"] }).dropped).toEqual([{ path: "0", why: "motion needs items: 2-8 names" }]);
    }
  });
});
