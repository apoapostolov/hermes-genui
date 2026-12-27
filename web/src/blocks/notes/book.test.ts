import { describe, expect, it } from "vitest";
import {
  afterParagraph, backMatrix, cutBy, dragProgress, dragReach, fingerWay, foldAt, foldedWidth, landing, leanOf, liftOf, mirrorMatrix, mirrored, paced,
  pageOfOffset, pastFold, restingPage, turnsOver,
} from "./book";

describe("a note's pages", () => {
  it("spreads a chapter's figures through its paragraphs, the last one after the last", () => {
    const places = (figures: number, paragraphs: number) => Array.from({ length: figures }, (_, i) => afterParagraph(i, figures, paragraphs));
    expect(places(1, 3)).toEqual([2]);
    expect(places(2, 2)).toEqual([0, 1]);
    expect(places(2, 3)).toEqual([1, 2]);
    expect(places(3, 3)).toEqual([0, 1, 2]);
    expect(places(2, 1)).toEqual([0, 0]);
  });

  it("finds the page a place falls on", () => {
    expect(pageOfOffset(20, 354)).toBe(0);
    expect(pageOfOffset(374, 354)).toBe(1);
    expect(pageOfOffset(1090, 354)).toBe(3);
    expect(pageOfOffset(20, 0)).toBe(0);
    expect(pageOfOffset(-5, 354)).toBe(0);
  });

  it("rests on the nearest page, inside the book", () => {
    expect(restingPage(360, 354, 7)).toBe(1);
    expect(restingPage(170, 354, 7)).toBe(0);
    expect(restingPage(9000, 354, 7)).toBe(6);
    expect(restingPage(-40, 354, 7)).toBe(0);
    expect(restingPage(0, 0, 1)).toBe(0);
  });
});

describe("turning a page", () => {
  const sheet = { spine: 0, width: 300, height: 500 };
  const page = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 500 }, { x: 0, y: 500 }];
  const round = (points: { x: number; y: number }[]) => points.map((point) => [Math.round(point.x), Math.round(point.y)]);

  it("starts its crease at the outer corner, leaning, and ends upright at the spine", () => {
    const first = foldAt(sheet, 0);
    expect(first.at).toEqual({ x: 300, y: 500 });
    expect(leanOf(first)).toBeCloseTo(0.3, 6);
    // Nothing is folded yet: no part of the page lies past the crease.
    expect(foldedWidth(cutBy(page, first, true), first)).toBeCloseTo(0, 6);
    const half = foldAt(sheet, 0.5);
    expect(half.at.x).toBe(150);
    expect(leanOf(half)).toBeCloseTo(0.075, 6);
    const last = foldAt(sheet, 1);
    expect(last.at.x).toBe(0);
    expect(leanOf(last)).toBeCloseTo(0, 6);
    expect(round(cutBy(page, last, false))).toEqual([[0, 0], [0, 500]]);
  });

  it("lifts the corner first: a small triangle, mirrored back onto the page", () => {
    const fold = foldAt(sheet, 0.1);
    const folded = cutBy(page, fold, true);
    expect(folded.length).toBe(3);
    // The corner of the page now lies up and to the left of where it was, still on the page.
    const corner = mirrored(fold, { x: 300, y: 500 });
    expect(corner.x).toBeLessThan(300);
    expect(corner.x).toBeGreaterThan(0);
    expect(corner.y).toBeLessThan(500);
    expect(corner.y).toBeGreaterThan(0);
  });

  it("cuts a page in two along an upright crease, and mirrors across it", () => {
    const upright = { at: { x: 150, y: 500 }, along: { x: 0, y: 1 } };
    expect(pastFold(upright, { x: 200, y: 40 })).toBe(50);
    expect(pastFold(upright, { x: 100, y: 40 })).toBe(-50);
    expect(round(cutBy(page, upright, true))).toEqual([[150, 0], [300, 0], [300, 500], [150, 500]]);
    expect(round(cutBy(page, upright, false))).toEqual([[0, 0], [150, 0], [150, 500], [0, 500]]);
    expect(mirrored(upright, { x: 200, y: 40 })).toEqual({ x: 100, y: 40 });
    expect(foldedWidth(cutBy(page, upright, true), upright)).toBe(150);
    // The print showing through: mirrored about x = 150.
    const [a, b, c, d, e, f] = mirrorMatrix(upright);
    expect([a, b, c, d, e, f].map((n) => Math.round(n) + 0)).toEqual([-1, 0, 0, 1, 300, 0]);
  });

  it("lays the next left-hand page of an open book on the back of the fold, unmirrored", () => {
    const upright = { at: { x: 600, y: 500 }, along: { x: 0, y: 1 } };
    expect(backMatrix(upright, 450).map((n) => Math.round(n) + 0)).toEqual([1, 0, 0, 1, 300, 0]);
    // Turned all the way (the crease at the spine) it lies exactly where the left-hand page is.
    const atSpine = { at: { x: 450, y: 500 }, along: { x: 0, y: 1 } };
    expect(backMatrix(atSpine, 450).map((n) => Math.round(n) + 0)).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it("waits for a finger to choose its way", () => {
    expect(fingerWay(4, -3)).toBe("undecided");
    expect(fingerWay(-14, 3)).toBe("sideways");
    expect(fingerWay(5, 30)).toBe("updown");
    expect(fingerWay(12, -12)).toBe("updown");
  });

  it("keeps the folded corner under the finger, and decides on letting go", () => {
    expect(dragReach(false, true, 354)).toBe(708);
    expect(dragReach(false, false, 354)).toBe(354);
    expect(dragReach(true, true, 944)).toBe(944);
    expect(dragProgress(0, 708)).toBe(0);
    expect(dragProgress(177, 708)).toBe(0.25);
    expect(dragProgress(900, 708)).toBe(1);
    expect(dragProgress(-40, 708)).toBe(0);
    expect(dragProgress(150, 0)).toBe(0);
    expect(turnsOver(30)).toBe(false);
    expect(turnsOver(80)).toBe(true);
  });

  it("lifts the paper off the page as it folds, and lays it down as it lands", () => {
    expect(liftOf(0, 0)).toBe(0);
    expect(liftOf(35, 0.1)).toBe(0.5);
    expect(liftOf(150, 0.5)).toBe(1);
    expect(liftOf(300, 0.95)).toBeCloseTo(0.3, 6);
    expect(liftOf(300, 1)).toBe(0);
  });

  it("only slows a page a finger let go of", () => {
    expect(landing(0)).toBe(0);
    expect(landing(0.5)).toBe(0.875);
    expect(landing(1)).toBe(1);
  });

  it("lifts slowly and lands slowly", () => {
    expect(paced(0)).toBe(0);
    expect(paced(0.25)).toBeCloseTo(0.0625, 6);
    expect(paced(0.5)).toBe(0.5);
    expect(paced(1)).toBe(1);
  });
});
