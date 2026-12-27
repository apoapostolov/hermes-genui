import { describe, expect, it } from "vitest";
import {
  alongLine, barShare, barsStacked, countAt, decimalsOf, endValueShows, labelBeside, linePoints,
  lineScale, slideAt, progressOf, shownAt,
} from "./deck";

describe("the slide a story rests on", () => {
  it("is the one nearest to where the row is scrolled, never outside the slides", () => {
    expect(slideAt(0, 350, 5)).toBe(0);
    expect(slideAt(340, 350, 5)).toBe(1);
    expect(slideAt(160, 350, 5)).toBe(0);
    expect(slideAt(190, 350, 5)).toBe(1);
    expect(slideAt(9999, 350, 5)).toBe(4);
    expect(slideAt(-40, 350, 5)).toBe(0);
  });
  it("is the first while the row has no width yet", () => {
    expect(slideAt(300, 0, 5)).toBe(0);
    expect(slideAt(0, 350, 0)).toBe(0);
  });
});

describe("a number counting up", () => {
  it("starts at nothing, ends on the figure, and slows into it", () => {
    expect(countAt(20000, 0, 900)).toBe(0);
    expect(countAt(20000, 450, 900)).toBe(17500);
    expect(countAt(20000, 900, 900)).toBe(20000);
    expect(countAt(20000, 5000, 900)).toBe(20000);
    expect(countAt(80000, 0, 0)).toBe(80000);
  });
  it("keeps the figure's own decimals, at most two", () => {
    expect(decimalsOf(20000)).toBe(0);
    expect(decimalsOf(8.5)).toBe(1);
    expect(decimalsOf(3.14159)).toBe(2);
    expect(decimalsOf(1e21)).toBe(0);
    expect(countAt(8.5, 450, 900)).toBe(7.4);
    expect(countAt(-12, 900, 900)).toBe(-12);
  });
});

describe("bars", () => {
  it("are as wide as their share of the largest, and never too thin to see", () => {
    expect(barShare(120000, 200000)).toBe(0.6);
    expect(barShare(200000, 200000)).toBe(1);
    expect(barShare(1, 200000)).toBe(0.02);
    expect(barShare(0, 200000)).toBe(0);
    expect(barShare(0, 0)).toBe(0);
  });
  it("stack while there are three or fewer", () => {
    expect(barsStacked(2)).toBe(true);
    expect(barsStacked(3)).toBe(true);
    expect(barsStacked(4)).toBe(false);
  });
});

describe("a fade or a zoom between slides", () => {
  it("knows how far along its slides the row is", () => {
    expect(progressOf(0, 350, 0)).toBe(0);
    expect(progressOf(525, 350, 0)).toBe(1.5);
    expect(progressOf(0, 0, 2)).toBe(2);   // not laid out yet: on the slide it rests on
  });
  it("shows one slide fully at rest, and has it gone before the next one comes", () => {
    expect(shownAt(2, 2)).toBe(1);
    expect(shownAt(2, 2.25)).toBe(0.5);
    expect(shownAt(2, 2.5)).toBe(0);
    expect(shownAt(3, 2.5)).toBe(0);     // half-way: neither is seen
    expect(shownAt(3, 2.75)).toBe(0.5);
    expect(shownAt(3, 3)).toBe(1);
    expect(shownAt(0, 3)).toBe(0);
  });
});

describe("a line", () => {
  it("is measured from zero unless its values lie on both sides of it", () => {
    expect(lineScale([0, 40, 80])).toEqual({ low: 0, high: 80 });
    expect(lineScale([70, 75, 80])).toEqual({ low: 0, high: 80 });
    expect(lineScale([10000, 16105])).toEqual({ low: 0, high: 16105 });
    expect(lineScale([-80, -40])).toEqual({ low: -80, high: 0 });
    expect(lineScale([-5, 5])).toEqual({ low: -5, high: 5 });
  });
  it("runs through the middle when it is flat, and along the axis when it is all nothing", () => {
    expect(lineScale([3, 3, 3])).toEqual({ low: 0, high: 6 });
    expect(lineScale([-3, -3])).toEqual({ low: -6, high: 0 });
    expect(lineScale([0, 0, 0])).toEqual({ low: 0, high: 1 });
  });
  it("spreads its points evenly, the lowest at the bottom", () => {
    expect(linePoints([0, 100, 200])).toEqual([{ x: 30, y: 146 }, { x: 160, y: 95 }, { x: 290, y: 44 }]);
    const flat = linePoints([3, 3, 3]);
    expect(flat.every((point) => point.y === 95)).toBe(true);   // through the middle
    // A rise from 10,000 keeps its true size: it starts well above the axis.
    expect(Math.round(linePoints([10000, 13000, 16105])[0].y)).toBe(83);
  });
  it("knows how far along it each point is", () => {
    expect(alongLine([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).toEqual([0, 0.5, 1]);
    expect(alongLine([{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 30, y: 90 }])).toEqual([0, 0.5, 1]);
    expect(alongLine([{ x: 5, y: 5 }])).toEqual([0]);
  });
  it("writes a value above its point, under it near the top, and inside the picture at the sides", () => {
    expect(labelBeside({ x: 160, y: 95 })).toEqual({ x: 160, y: 83, anchor: "middle" });
    expect(labelBeside({ x: 290, y: 44 })).toEqual({ x: 296, y: 32, anchor: "end" });
    expect(labelBeside({ x: 30, y: 146 })).toEqual({ x: 24, y: 134, anchor: "start" });
    expect(labelBeside({ x: 160, y: 20 })).toEqual({ x: 160, y: 40, anchor: "middle" });
  });
  it("leaves the end's value out when a marked point is at the end or too near it", () => {
    const points = linePoints([0, 1, 2, 3, 4, 5]);   // x: 30, 82, 134, 186, 238, 290
    expect(endValueShows(points, undefined)).toBe(true);
    expect(endValueShows(points, 2)).toBe(true);
    expect(endValueShows(points, 4)).toBe(false);
    expect(endValueShows(points, 5)).toBe(false);
  });
});
