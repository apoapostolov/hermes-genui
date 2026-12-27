import { describe, expect, it } from "vitest";
import {
  along, barOpened, barsStanding, between, bubbleAt, decimalsFor, frameAtX, frameMs, frameNear, framesAt, gently, headAt, labelsToWrite, lineSoFar, onCircle, placesOf,
  radiusOf, readingAt, rounded, scaleOf, sharesOf, slicePath, stackOf, totalOf, unitIsAWord, valuesBetween,
} from "./play";

describe("the film's clock", () => {
  it("takes about eight seconds, never rushed and never dragging", () => {
    expect(frameMs(3)).toBe(1600);
    expect(frameMs(9)).toBe(1000);
    expect(frameMs(40)).toBe(450);
    expect(frameMs(1)).toBe(1600);
  });
  it("knows which two frames a moment lies between", () => {
    expect(framesAt(2.25, 5)).toEqual({ from: 2, to: 3, share: 0.25 });
    expect(framesAt(4, 5)).toEqual({ from: 4, to: 4, share: 0 });
    expect(framesAt(-1, 5)).toEqual({ from: 0, to: 1, share: 0 });
    expect(framesAt(99, 5)).toEqual({ from: 4, to: 4, share: 0 });
  });
  it("shows the nearer frame's label", () => {
    expect(frameNear(2.25, 5)).toBe(2);
    expect(frameNear(2.5, 5)).toBe(3);
    expect(frameNear(9.9, 5)).toBe(4);
  });
});

describe("a reading between two frames", () => {
  it("glides between two readings", () => {
    expect(between(10, 20, 0.25)).toBe(12.5);
    expect(readingAt(10, 20, 0.25)).toEqual({ value: 12.5, shown: 1 });
  });
  it("fades out and in where a frame has no reading", () => {
    expect(readingAt(10, null, 0.25)).toEqual({ value: 10, shown: 0.75 });
    expect(readingAt(null, 20, 0.25)).toEqual({ value: 20, shown: 0.25 });
    expect(readingAt(null, null, 0.5)).toBeNull();
  });
  it("changes places gently", () => {
    expect(gently(0)).toBe(0);
    expect(gently(0.25)).toBe(0.125);
    expect(gently(0.5)).toBe(0.5);
    expect(gently(1)).toBe(1);
  });
  it("shows numbers as exactly as they were written, to two decimals at most", () => {
    expect(decimalsFor([120, 3.9, 4.25])).toBe(2);
    expect(decimalsFor([120, 90])).toBe(0);
    expect(decimalsFor([1.23456])).toBe(2);
    expect(rounded(12.3456, 1)).toBe(12.3);
  });
});

describe("a race", () => {
  it("places the highest first, keeps the items' order on a tie, and puts items with no reading last", () => {
    expect(placesOf([120, 190, null, 190])).toEqual([2, 0, 3, 1]);
    expect(placesOf([null, null])).toEqual([0, 1]);
  });
});

describe("a race's unit", () => {
  it("is written once above the bars when it is a word, and stays with the number when it is a sign", () => {
    for (const word of ["million", "cups", "sold", "runs scored"]) expect(unitIsAWord(word)).toBe(true);
    for (const sign of ["₹", "%", "km", "$", "M", "", undefined]) expect(unitIsAWord(sign)).toBe(false);
  });
});

describe("bubbles", () => {
  it("gives a plain axis round ends that hold every value", () => {
    expect(scaleOf([120, 90, 160], false)).toEqual({ low: 80, high: 160, ticks: [80, 100, 120, 140, 160], log: false });
    expect(scaleOf([], false)).toEqual({ low: 0, high: 1, ticks: [0, 1], log: false });
    expect(along(scaleOf([120, 90, 160], false), 100)).toBe(0.25);
  });
  it("ends a log axis at the nearest 1, 2 or 5 on either side, and writes no more than six steps", () => {
    const scale = scaleOf([800, 45000], true);
    expect(scale).toEqual({ low: 500, high: 50000, ticks: [500, 1000, 5000, 10000, 50000], log: true });
    expect(along(scale, 5000)).toBeCloseTo(0.5);
    expect(scaleOf([120, 180], true)).toEqual({ low: 100, high: 200, ticks: [100, 200], log: true });
    expect(scaleOf([500, 500], true)).toEqual({ low: 500, high: 1000, ticks: [500, 1000], log: true });
    // Too many steps: the 2s go first (the axis still ends at 0.02), then everything but the 1s.
    expect(scaleOf([0.03, 4], true)).toEqual({ low: 0.02, high: 5, ticks: [0.05, 0.1, 0.5, 1, 5], log: true });
    expect(scaleOf([3, 4e9], true).ticks).toEqual([10, 1000, 1e5, 1e7, 1e9]);
    expect(scaleOf([3, 1e15], true).ticks.length).toBeLessThanOrEqual(6);
    // A value at or under zero has no place on a log axis: the axis is a plain one.
    expect(scaleOf([0, 50], true).log).toBe(false);
  });
  it("draws a bubble's area, not its radius, by its size", () => {
    expect(radiusOf(200, 800, 28)).toBe(14);
    expect(radiusOf(800, 800, 28)).toBe(28);
    expect(radiusOf(1, 800, 28)).toBe(4);
    expect(radiusOf(undefined, 0, 28)).toBe(8);
  });
  it("moves a bubble in a straight line on the screen, and fades it where a frame has no reading", () => {
    const place = (bubble: { x: number; y: number }) => ({ cx: bubble.x * 10, cy: 100 - bubble.y });
    expect(bubbleAt({ x: 0, y: 0, size: 10 }, { x: 10, y: 20, size: 30 }, 0.5, place))
      .toEqual({ cx: 50, cy: 90, x: 5, y: 10, size: 20, shown: 1 });
    expect(bubbleAt({ x: 1, y: 2 }, null, 0.25, place)).toEqual({ cx: 10, cy: 98, x: 1, y: 2, size: undefined, shown: 0.75 });
    expect(bubbleAt(null, { x: 1, y: 2 }, 0.25, place)?.shown).toBe(0.25);
    expect(bubbleAt(null, null, 0.5, place)).toBeNull();
  });
});

describe("a line that draws itself", () => {
  const p = (at: number, value: number) => ({ x: at, y: value });

  it("is drawn up to the moment, ending between its two frames", () => {
    expect(lineSoFar([10, 20, 30], 1.5, p)).toEqual([[p(0, 10), p(1, 20), p(1.5, 25)]]);
    expect(lineSoFar([10, 20, 30], 0, p)).toEqual([[p(0, 10)]]);
    expect(lineSoFar([10, 20, 30], 2, p)).toEqual([[p(0, 10), p(1, 20), p(2, 30)]]);
  });
  it("is never drawn across a frame with no reading", () => {
    expect(lineSoFar([10, null, 30, 40], 3, p)).toEqual([[p(0, 10)], [p(2, 30), p(3, 40)]]);
    // The next frame has no reading: the line waits where it is.
    expect(lineSoFar([10, null, 30], 0.5, p)).toEqual([[p(0, 10)]]);
    // Only the next frame has one: nothing is drawn towards it before it arrives.
    expect(lineSoFar([10, null, 30], 1.5, p)).toEqual([[p(0, 10)]]);
    expect(lineSoFar([null, null, 5], 1, p)).toEqual([]);
  });
  it("has its head where the line ends, fading where a reading is missing", () => {
    expect(headAt([10, 20, 30], 1.5)).toEqual({ at: 1.5, value: 25, shown: 1 });
    expect(headAt([10, 20, 30], 2)).toEqual({ at: 2, value: 30, shown: 1 });
    expect(headAt([10, null], 0.25)).toEqual({ at: 0, value: 10, shown: 0.75 });
    expect(headAt([null, 20], 0.25)).toEqual({ at: 1, value: 20, shown: 0.25 });
    expect(headAt([null, null], 0.5)).toBeNull();
  });
  it("never writes a value crossing zero as -0", () => {
    expect(Object.is(rounded(-0.2, 0), 0)).toBe(true);
    expect(rounded(-0.26, 1)).toBe(-0.3);
  });
  it("writes as many of the frames' labels as there is room for", () => {
    expect(labelsToWrite(5, 6)).toEqual([0, 1, 2, 3, 4]);
    expect(labelsToWrite(12, 6)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(labelsToWrite(40, 6)).toEqual([0, 7, 14, 21, 28, 35]);
    expect(labelsToWrite(3, 0)).toEqual([0]);
  });
});

describe("a donut that changes", () => {
  it("gives each item its share of the whole", () => {
    expect(sharesOf([30, 10, 0])).toEqual([0.75, 0.25, 0]);
    expect(sharesOf([0, 0])).toEqual([0, 0]);
  });
  it("reads each item between two frames, a missing reading as nothing", () => {
    expect(valuesBetween([10, null], [20, 8], 0.5)).toEqual([15, 4]);
    expect(valuesBetween([10, 6], [20, null], 0.5)).toEqual([15, 3]);
  });
  it("starts at the top and goes clockwise", () => {
    expect(onCircle(100, 100, 50, 0)).toEqual({ x: 100, y: 50 });
    const quarter = onCircle(100, 100, 50, 0.25);
    expect(quarter.x).toBeCloseTo(150);
    expect(quarter.y).toBeCloseTo(100);
  });
  it("draws a slice between two radii, the whole ring as two halves, and nothing for nothing", () => {
    expect(slicePath(100, 100, 50, 30, 0, 0.25)).toBe("M100.0 50.0A50 50 0 0 1 150.0 100.0L130.0 100.0A30 30 0 0 0 100.0 70.0Z");
    expect(slicePath(100, 100, 50, 30, 0, 0.75)).toContain("A50 50 0 1 1");
    expect(slicePath(100, 100, 50, 30, 0, 1).split("M").length - 1).toBe(2);
    expect(slicePath(100, 100, 50, 30, 0.4, 0.4)).toBe("");
  });
});

describe("stacked bars that build up", () => {
  it("stacks the items from the bottom up, a missing reading taking no room", () => {
    expect(stackOf([30, null, 10])).toEqual([{ from: 0, to: 30 }, { from: 30, to: 30 }, { from: 30, to: 40 }]);
    expect(totalOf([30, null, 10])).toBe(40);
  });
  it("stands every bar the film has passed, and grows the next", () => {
    expect(barsStanding(1.5, 4)).toEqual([1, 1, 0.5, 0]);
    expect(barsStanding(0, 3)).toEqual([1, 0, 0]);
    expect(barsStanding(2, 3)).toEqual([1, 1, 1]);
  });
});

describe("slicePath: all but a sliver of the ring", () => {
  it("is two halves, so its inner arc never starts and ends at one point", () => {
    const path = slicePath(85, 85, 83, 53, 0, 0.99987);
    expect(path.split("M").length - 1).toBe(2);
    for (const half of path.split("M").filter(Boolean)) {
      const inner = /L([\d.]+ [\d.]+)A53 53 0 \d 0 ([\d.]+ [\d.]+)Z/.exec(half)!;
      expect(inner[1]).not.toBe(inner[2]);
    }
  });
});

describe("a tap on a drawing", () => {
  it("means the frame nearest the finger", () => {
    expect(frameAtX(60, 50, 250, 5)).toBe(0);
    expect(frameAtX(140, 50, 250, 5)).toBe(2);
    expect(frameAtX(240, 50, 250, 5)).toBe(4);
    expect(frameAtX(10, 50, 250, 5)).toBe(0);
    expect(frameAtX(900, 50, 250, 5)).toBe(4);
    expect(frameAtX(140, 50, 250, 1)).toBe(0);
  });

  it("keeps a bar's card open only while the film stays where it was", () => {
    expect(barOpened({ frame: 1, when: 3 }, 3)).toBe(1);
    expect(barOpened({ frame: 1, when: 3 }, 3.4)).toBeNull();
    expect(barOpened(null, 2)).toBeNull();
  });
});
