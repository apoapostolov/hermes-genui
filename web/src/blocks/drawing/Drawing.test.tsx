import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { readBlocksNoted } from "../../core/readBlocks";
import { Blocks } from "../../core/Blocks";

afterEach(cleanup);

const day = { type: "drawing", title: "Day and night", caption: "The Earth turns once a day.",
  svg: '<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><circle cx="80" cy="100" r="36" fill="currentColor"/></svg>' };

describe("Drawing", () => {
  it("shows the cleaned drawing as an image, with its title, caption and shape", () => {
    const read = readBlocksNoted([day]);
    expect(read.dropped).toEqual([]);
    const { container } = render(<Blocks blocks={read.blocks} />);
    expect(screen.getByText("Day and night")).toBeTruthy();
    expect(screen.getByText("The Earth turns once a day.")).toBeTruthy();
    const img = container.querySelector("img.hb-drawing-picture") as HTMLImageElement;
    expect(img.alt).toBe("The Earth turns once a day.");
    expect(img.style.aspectRatio).toBe("2 / 1");
    const shown = decodeURIComponent(img.src.split(",")[1]);
    expect(img.src.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(shown).toContain("<circle");
    expect(shown).not.toContain("script");
    expect(shown).not.toContain("onload");
    // Nothing of the drawing is put into the page itself.
    expect(container.querySelector("svg")).toBeNull();
  });

  it("takes the new colour when the colour round it changes", () => {
    const { container } = render(<Blocks blocks={readBlocksNoted([day]).blocks} />);
    const figure = container.querySelector("figure.hb-drawing") as HTMLElement;
    const ink = () => decodeURIComponent((container.querySelector("img.hb-drawing-picture") as HTMLImageElement).src.split(",")[1]);
    figure.style.color = "rgb(10, 20, 30)";
    expect(ink()).not.toContain("rgb(10, 20, 30)");
    const ended = new Event("transitionend", { bubbles: true });
    Object.defineProperty(ended, "propertyName", { value: "color" });
    fireEvent(figure, ended);
    expect(ink()).toContain("rgb(10, 20, 30)");
  });

  it("says so in words where the page allows no such image", () => {
    const { container } = render(<Blocks blocks={readBlocksNoted([day]).blocks} />);
    fireEvent.error(container.querySelector("img.hb-drawing-picture") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("This drawing can't be shown on this page.")).toBeTruthy();
    expect(screen.getByText("The Earth turns once a day.")).toBeTruthy();
  });

  it("drops a drawing it cannot make safe sense of, and says why", () => {
    const why = "drawing needs one well-formed <svg> with a viewBox, of at most 20000 characters";
    expect(readBlocksNoted([{ type: "drawing", svg: "<svg><circle r='4'/></svg>" }]).dropped).toEqual([{ path: "0", why }]);
    expect(readBlocksNoted([{ type: "drawing", svg: "<b>hi</b>" }]).dropped).toEqual([{ path: "0", why }]);
    expect(readBlocksNoted([{ type: "drawing" }]).dropped).toEqual([{ path: "0", why: "drawing needs svg" }]);
  });
});
