import { describe, expect, it } from "vitest";
import { colourParts, groundOf, isLight, isSolid, rowsArriveMs, stayMs } from "./show";
import type { StorySlide } from "./read";

const slide = (more: Partial<StorySlide>): StorySlide => ({ title: "x".repeat(20), ...more });

describe("how long a slide stays while the story plays itself", () => {
  it("gives time to read, more for blocks, and enough for a film", () => {
    expect(stayMs(slide({}))).toBe(4500);
    expect(stayMs(slide({ text: "y".repeat(100) }))).toBe(5400);
    expect(stayMs(slide({ text: "y".repeat(100), children: [{ type: "chart" } as any] }))).toBe(9400);
    // A list's rows arrive one at a time while it plays: the slide waits for them, and then to read them.
    const rows = (count: number) => ({ type: "list", ranked: false, items: Array.from({ length: count }, (_, i) => ({ title: `Row ${i}` })) } as any);
    expect(rowsArriveMs(slide({ children: [rows(4)] }))).toBe(1800);
    expect(rowsArriveMs(slide({ children: [rows(12)] }))).toBe(3900);
    expect(rowsArriveMs(slide({ children: [{ type: "chart" } as any] }))).toBe(0);
    expect(stayMs(slide({ children: [rows(4)] }))).toBe(stayMs(slide({ children: [{ type: "chart" } as any] })));
    expect(stayMs(slide({ children: [rows(12)] }))).toBe(6800);
    expect(stayMs(slide({ text: "y".repeat(100), children: [{ type: "motion" } as any] }))).toBe(14000);
    expect(stayMs(slide({ children: [{ type: "motion" } as any] }))).toBe(10400);
    expect(stayMs(slide({ text: "y".repeat(900) }))).toBe(14000);
  });
});

describe("the screen behind a story shown full screen", () => {
  it("reads a computed colour", () => {
    expect(colourParts("rgb(20, 20, 24)")).toEqual([20, 20, 24, 1]);
    expect(colourParts("rgba(0, 0, 0, 0)")).toEqual([0, 0, 0, 0]);
    expect(colourParts("rgb(20 20 24 / 0.5)")).toEqual([20, 20, 24, 0.5]);
    expect(colourParts("color(srgb 0.1 0.1 0.1)")).toBeNull();
  });
  it("knows light text from dark", () => {
    expect(isLight("rgb(245, 245, 247)")).toBe(true);
    expect(isLight("rgb(31, 35, 40)")).toBe(false);
    expect(isLight("canvastext")).toBe(false);
  });
  it("knows a solid background, in whatever way the browser writes it", () => {
    for (const solid of ["rgb(250, 250, 250)", "oklch(0.2 0 0)", "color(srgb 0.5 0 0.5)", "oklch(0.2 0 0 / 1)"]) expect(isSolid(solid)).toBe(true);
    for (const clear of ["rgba(0, 0, 0, 0.03)", "rgba(0, 0, 0, 0)", "color(srgb 0.5 0 0.5 / 0.4)", "transparent", ""]) expect(isSolid(clear)).toBe(false);
    expect(groundOf(["rgba(0, 0, 0, 0)", "oklch(0.2 0 0)", "rgb(255, 255, 255)"], "rgb(245, 245, 247)")).toBe("oklch(0.2 0 0)");
  });
  it("is the first solid background above the story, or the opposite of the text", () => {
    expect(groundOf(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.03)", "rgb(250, 250, 250)", "rgb(0, 0, 0)"], "rgb(31, 35, 40)")).toBe("rgb(250, 250, 250)");
    expect(groundOf(["rgba(0, 0, 0, 0)"], "rgb(245, 245, 247)")).toBe("#111214");
    expect(groundOf([], "rgb(31, 35, 40)")).toBe("#ffffff");
  });
});
