import { describe, expect, it } from "vitest";
import { familyOf, halvesOf, lookOf, piecesOf, titleSize } from "./looks";

describe("the looks of a note", () => {
  it("takes a look by its name, or by another word for it", () => {
    expect(lookOf("newspaper")).toBe("newspaper");
    expect(lookOf(" Cloth book ")).toBe("cloth");
    expect(lookOf("cloth_green")).toBe("cloth-green");
    expect(lookOf("Newsprint")).toBe("newspaper");
    for (const junk of ["sepia", "", "constructor", 7, null, undefined, ["cloth"]]) expect(lookOf(junk)).toBeUndefined();
  });

  it("knows which of the four choices a look belongs to", () => {
    expect(familyOf("cloth-blue")).toBe("cloth");
    expect(familyOf("magazine")).toBe("magazine");
    expect(familyOf("plain")).toBe("plain");
  });

  it("splits a title at its one dash, and leaves any other title whole", () => {
    expect(halvesOf("One per cent a day — Atomic Habits")).toEqual(["One per cent a day", "Atomic Habits"]);
    expect(halvesOf("Thinking – fast")).toEqual(["Thinking", "fast"]);
    expect(halvesOf("A — B — C")).toEqual(["A — B — C"]);
    expect(halvesOf("Well-known facts")).toEqual(["Well-known facts"]);
    expect(piecesOf("The Margin · 25 December")).toEqual(["The Margin", "25 December"]);
  });

  it("sets a short title large and a long one small enough to fit", () => {
    expect(titleSize("Four Books, One Front Page", "newspaper")).toBe(47);
    expect(titleSize("Copying", "cloth")).toBe(40);
    expect(titleSize("Photosynthesis", "newspaper")).toBeLessThan(39);
    expect(titleSize("Understanding extraordinarily complicated photosynthesis for people who are new to it", "magazine")).toBe(28);
  });
});
