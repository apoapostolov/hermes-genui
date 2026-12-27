import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readBlocks } from "../../core/readBlocks";
import { Blocks } from "../../core/Blocks";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const race = { type: "motion", kind: "race", title: "Cups sold by shop", unit: "cups", items: ["North", "South", "East"],
  frames: [{ label: "Jan", values: [120, 90, null] }, { label: "Feb", values: [130, 150, 80] }, { label: "Mar", values: [125, 190, 170] }] };
const bubbles = { type: "motion", kind: "bubbles", title: "Three shops", x: { label: "Price", unit: "₹" }, y: { label: "Rating" },
  size: { label: "Cups a day" }, items: ["North", "South"],
  frames: [{ label: "2023", values: [[120, 3.9, 200], [90, 4.2, 150]] }, { label: "2024", values: [[140, 4.3, 300], [110, 4.5, 320]] }] };
const draw = (block: unknown) => render(<Blocks blocks={readBlocks([block])} />);
const rows = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-motion-row")) as HTMLElement[];
const slider = (container: HTMLElement) => container.querySelector(".hb-motion-time") as HTMLInputElement;

const lines = { type: "motion", kind: "lines", title: "Cups a day", unit: "cups", items: ["North", "South"],
  frames: [{ label: "Jan", values: [100, 60] }, { label: "Feb", values: [120, null] }, { label: "Mar", values: [90, 140] }] };
const keys = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-motion-key")) as HTMLButtonElement[];
const drawnLines = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-motion-line")) as SVGPolylineElement[];

describe("Motion: lines", () => {
  it("starts with a dot for each item and its first value beside its name", () => {
    const { container } = draw(lines);
    expect(screen.getByText("Cups a day")).toBeTruthy();
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Jan");
    // Nothing is drawn yet but the heads: a line needs two points.
    expect(drawnLines(container).length).toBe(0);
    expect(container.querySelectorAll(".hb-motion-head").length).toBe(2);
    // "cups" is a word: once over the axis, the numbers alone beside the names.
    expect(keys(container).map((key) => key.textContent)).toEqual(["North100", "South60"]);
    expect(container.querySelector(".hb-motion-axis-name")?.textContent).toBe("cups");
    expect(container.querySelector(".hb-motion-lines svg")?.getAttribute("aria-label")).toBe("Jan: North 100 cups, South 60 cups");
    // Every frame's label fits under a chat column.
    expect(Array.from(container.querySelectorAll(".hb-motion-lines .hb-motion-tick")).map((tick) => tick.textContent).slice(-3)).toEqual(["Jan", "Feb", "Mar"]);
  });

  it("draws each line as far as the slider is put, and never across a missing reading", () => {
    const { container } = draw(lines);
    fireEvent.change(slider(container), { target: { value: "0.5" } });
    // North is half-way to February (110); South has no reading there: it waits at January and fades.
    expect(keys(container)[0].textContent).toBe("North110");
    expect(drawnLines(container).length).toBe(1);
    expect(drawnLines(container)[0].getAttribute("points")?.split(" ").length).toBe(2);
    const heads = Array.from(container.querySelectorAll(".hb-motion-head")) as SVGCircleElement[];
    expect(heads[1].style.opacity).toBe("0.5");

    fireEvent.change(slider(container), { target: { value: "2" } });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Mar");
    expect(keys(container).map((key) => key.textContent)).toEqual(["North90", "South140"]);
    // North is one line of three points; South is two readings with a gap between: no line joins them.
    expect(drawnLines(container).length).toBe(1);
    expect(drawnLines(container)[0].getAttribute("points")?.split(" ").length).toBe(3);
    expect(container.querySelector(".hb-motion-lines svg")?.getAttribute("aria-label")).toBe("Mar: North 90 cups, South 140 cups");
  });

  it("brings a line forward when its name is tapped, and lets it go at the next tap", () => {
    const { container } = draw(lines);
    const [north, south] = keys(container);
    fireEvent.click(south);
    expect(south.getAttribute("aria-pressed")).toBe("true");
    expect(north.style.opacity).toBe("0.25");
    expect(south.style.opacity).toBe("1");
    fireEvent.click(south);
    expect(south.getAttribute("aria-pressed")).toBe("false");
    expect(north.style.opacity).toBe("1");
  });

  it("lets a picked line go when an update leaves fewer lines than the one picked", () => {
    const { container, rerender } = draw(lines);
    fireEvent.click(keys(container)[1]);
    const one = { ...lines, items: ["North"], frames: lines.frames.map((frame) => ({ label: frame.label, values: [frame.values[0]] })) };
    rerender(<Blocks blocks={readBlocks([one])} />);
    expect(keys(container).length).toBe(1);
    expect(keys(container)[0].style.opacity).toBe("1");
  });

  it("writes a value crossing zero as 0, and draws a film with no reading at all without a fault", () => {
    const crossing = { type: "motion", kind: "lines", items: ["A"], frames: [{ label: "a", values: [-1] }, { label: "b", values: [1] }] };
    const { container } = draw(crossing);
    fireEvent.change(slider(container), { target: { value: "0.4" } });
    expect(keys(container)[0].textContent).toBe("A0");
    cleanup();
    const empty = draw({ type: "motion", kind: "lines", items: ["A"], frames: [{ label: "a", values: [null] }, { label: "b", values: [null] }] });
    expect((empty.container.querySelector(".hb-motion-legend") as HTMLElement).style.getPropertyValue("--hb-motion-value-ch")).toBe("1");
  });

  it("draws one line alone, below zero too, with a sign kept on its number", () => {
    const { container } = draw({ type: "motion", kind: "lines", unit: "%", items: ["Growth"],
      frames: [{ label: "Q1", values: [-2.5] }, { label: "Q2", values: [1] }, { label: "Q3", values: [4] }] });
    expect(keys(container).map((key) => key.textContent)).toEqual(["Growth-2.5%"]);
    // One line has nothing to be picked from.
    expect(keys(container)[0].disabled).toBe(true);
    expect(container.querySelector(".hb-motion-axis-name")).toBeNull();
    // The axis runs through zero: its line is the strong one.
    expect(container.querySelectorAll(".hb-motion-lines .hb-motion-axis").length).toBe(1);
  });
});

const mix = { unit: "cups", items: ["North", "South"],
  frames: [{ label: "Jan", values: [30, 10] }, { label: "Feb", values: [20, 20] }, { label: "Mar", values: [10, null] }] };

describe("Motion: a donut", () => {
  const donut = { type: "motion", kind: "donut", title: "Who sells the cups", ...mix };
  const slices = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-motion-slice")) as SVGPathElement[];

  it("gives each item a slice of its share, the time and the whole in the middle", () => {
    const { container } = draw(donut);
    expect(slices(container).length).toBe(2);
    expect(keys(container).map((key) => key.textContent)).toEqual(["North75%", "South25%"]);
    expect(container.querySelector(".hb-motion-hub-now")?.textContent).toBe("Jan");
    expect(container.querySelector(".hb-motion-hub-whole")?.textContent).toBe("40 cups");
    expect(container.querySelector(".hb-motion-donut svg")?.getAttribute("aria-label")).toBe("Jan: North 75%, South 25%. All together 40 cups");
  });

  it("changes the slices with the time, and closes the slice of an item with no reading", () => {
    const { container } = draw(donut);
    const before = slices(container)[0].getAttribute("d");
    fireEvent.change(slider(container), { target: { value: "1" } });
    expect(keys(container).map((key) => key.textContent)).toEqual(["North50%", "South50%"]);
    expect(slices(container)[0].getAttribute("d")).not.toBe(before);
    fireEvent.change(slider(container), { target: { value: "2" } });
    // South has no reading in March: North is the whole ring.
    expect(slices(container).length).toBe(1);
    expect(keys(container).map((key) => key.textContent)).toEqual(["North100%", "South"]);
    expect(container.querySelector(".hb-motion-hub-whole")?.textContent).toBe("10 cups");
  });

  it("steps the other slices back when a name is tapped", () => {
    const { container } = draw(donut);
    fireEvent.click(keys(container)[0]);
    expect(slices(container).map((slice) => slice.style.opacity)).toEqual(["1", "0.25"]);
  });

  it("picks a slice that is tapped: the middle reads its value and its name, and a second tap lets it go", () => {
    const { container } = draw(donut);
    fireEvent.click(slices(container)[1]);
    expect(slices(container).map((slice) => slice.style.opacity)).toEqual(["0.25", "1"]);
    expect(container.querySelector(".hb-motion-hub-picked")?.textContent).toBe("10 cups");
    expect(container.querySelector(".hb-motion-hub-name")?.textContent).toBe("South");
    expect(container.querySelector(".hb-motion-hub-whole")).toBeNull();
    fireEvent.click(slices(container)[1]);
    expect(container.querySelector(".hb-motion-hub-picked")).toBeNull();
    expect(container.querySelector(".hb-motion-hub-whole")?.textContent).toBe("40 cups");
  });

  it("writes a dash, not a zero, for a picked slice with no reading", () => {
    const { container } = draw(donut);
    fireEvent.click(keys(container)[1]);
    fireEvent.change(slider(container), { target: { value: "2" } });
    expect(container.querySelector(".hb-motion-hub-picked")?.textContent).toBe("–");
    expect(container.querySelector(".hb-motion-hub-name")?.textContent).toBe("South");
  });

  it("draws a quiet ring, and says so, at a moment with nothing to split", () => {
    const empty = { ...donut, frames: [{ label: "Jan", values: [0, null] }, { label: "Feb", values: [10, 30] }] };
    const { container } = draw(empty);
    expect(slices(container).length).toBe(0);
    expect(container.querySelector(".hb-motion-track")).not.toBeNull();
    expect(container.querySelector(".hb-motion-donut svg")?.getAttribute("aria-label")).toBe("Jan: nothing to show. All together 0 cups");
    expect(keys(container).map((key) => key.textContent)).toEqual(["North0%", "South"]);
    fireEvent.change(slider(container), { target: { value: "1" } });
    expect(container.querySelector(".hb-motion-track")).toBeNull();
    expect(slices(container).length).toBe(2);
  });
});

describe("Motion: stacked bars", () => {
  const stack = { type: "motion", kind: "stack", title: "Cups by shop", ...mix };
  const pieces = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-motion-piece")) as SVGRectElement[];

  it("starts with the first bar standing, its pieces from the bottom up and its total over it", () => {
    const { container } = draw(stack);
    expect(pieces(container).length).toBe(2);
    const [north, south] = pieces(container);
    // South's piece stands on North's.
    expect(Number(south.getAttribute("y")) + Number(south.getAttribute("height"))).toBeCloseTo(Number(north.getAttribute("y")));
    expect(Number(north.getAttribute("height")) / Number(south.getAttribute("height"))).toBeCloseTo(3);
    expect(container.querySelector(".hb-motion-total")?.textContent).toBe("40");
    expect(keys(container).map((key) => key.textContent)).toEqual(["North30", "South10"]);
    expect(container.querySelector(".hb-motion-stack .hb-motion-axis-name")?.textContent).toBe("cups");
  });

  it("builds a bar for every frame the film has reached, the next one growing", () => {
    const { container } = draw(stack);
    fireEvent.change(slider(container), { target: { value: "0.5" } });
    // The first bar whole, the second half-grown.
    expect(pieces(container).length).toBe(4);
    const grown = pieces(container)[2];
    const whole = pieces(container)[0];
    expect(Number(grown.getAttribute("height"))).toBeLessThan(Number(whole.getAttribute("height")));
    fireEvent.change(slider(container), { target: { value: "2" } });
    // March has no reading for South: its bar is North's piece alone.
    expect(pieces(container).length).toBe(5);
    expect(keys(container).map((key) => key.textContent)).toEqual(["North10", "South"]);
    expect(container.querySelector(".hb-motion-total")?.textContent).toBe("10");
    expect(container.querySelector(".hb-motion-stack svg")?.getAttribute("aria-label")).toBe("Mar: North 10 cups, South 0 cups. All together 10 cups");
  });
});

describe("Motion: a tap on a drawing", () => {
  const stack = { type: "motion", kind: "stack", title: "Cups by shop", ...mix };
  const columns = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-motion-stack .hb-motion-hit")) as SVGRectElement[];
  const card = (container: HTMLElement) => container.querySelector(".hb-motion-stack .hb-tip") as HTMLElement;

  it("puts the film on a bar that is tapped and writes its numbers on a card", () => {
    const { container } = draw(stack);
    expect(columns(container).length).toBe(3);
    expect(card(container).classList.contains("hb-tip-on")).toBe(false);
    fireEvent.click(columns(container)[1]);
    expect(slider(container).value).toBe("1");
    expect(card(container).classList.contains("hb-tip-on")).toBe(true);
    expect(card(container).querySelector(".hb-tip-title")?.textContent).toBe("Feb");
    expect(Array.from(card(container).querySelectorAll(".hb-tip-row")).map((row) => row.textContent)).toEqual(["North20 cups", "South20 cups"]);
    expect(card(container).querySelector(".hb-tip-note")?.textContent).toBe("All together 40 cups");
    // The same bar again: the card goes.
    fireEvent.click(columns(container)[1]);
    expect(card(container).classList.contains("hb-tip-on")).toBe(false);
  });

  it("puts the card away when the film moves on, and leaves out an item with no reading", () => {
    const { container } = draw(stack);
    fireEvent.click(columns(container)[2]);
    expect(Array.from(card(container).querySelectorAll(".hb-tip-row")).map((row) => row.textContent)).toEqual(["North10 cups"]);
    expect(card(container).querySelector(".hb-tip-note")).toBeNull();
    fireEvent.change(slider(container), { target: { value: "1.4" } });
    expect(card(container).classList.contains("hb-tip-on")).toBe(false);
    // Back on that bar by the slider alone: the card stays away until the bar is tapped.
    fireEvent.change(slider(container), { target: { value: "1" } });
    fireEvent.change(slider(container), { target: { value: "2" } });
    expect(card(container).classList.contains("hb-tip-on")).toBe(false);
    fireEvent.click(columns(container)[2]);
    expect(card(container).classList.contains("hb-tip-on")).toBe(true);
    // A bar the film has passed: its card opens, and the film (with every bar standing) stays where it is.
    fireEvent.click(columns(container)[0]);
    expect(slider(container).value).toBe("2");
    expect(card(container).querySelector(".hb-tip-title")?.textContent).toBe("Jan");
    expect(Array.from(card(container).querySelectorAll(".hb-tip-row")).map((row) => row.textContent)).toEqual(["North30 cups", "South10 cups"]);
  });

  it("does not start over by itself once the reader has touched it", () => {
    vi.useFakeTimers();
    const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { seen.push(callback); }
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { container } = draw(stack);
    // It comes into view; before it starts by itself, a bar is tapped.
    act(() => { seen[0]([{ isIntersecting: true }]); });
    fireEvent.click(columns(container)[2]);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(slider(container).value).toBe("2");
    expect(card(container).classList.contains("hb-tip-on")).toBe(true);
    vi.unstubAllGlobals();
  });

  it("puts a film of lines at the time that is tapped", () => {
    const { container } = draw(lines);
    const plot = container.querySelector(".hb-motion-lines .hb-motion-hit") as SVGRectElement;
    fireEvent.click(plot, { clientX: 5000 });
    expect(slider(container).value).toBe("2");
    expect(keys(container).map((key) => key.textContent)).toEqual(["North90", "South140"]);
    fireEvent.click(plot, { clientX: 0 });
    expect(slider(container).value).toBe("0");
  });
});

describe("Motion: a race", () => {
  it("starts on the first frame, the leader on top and filling the row", () => {
    const { container } = draw(race);
    expect(screen.getByText("Cups sold by shop")).toBeTruthy();
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Jan");
    const [north, south, east] = rows(container);
    expect(north.style.transform).toBe("translateY(20px)");
    expect(south.style.transform).toBe("translateY(50px)");
    const share = (row: HTMLElement) => (row.querySelector(".hb-motion-track") as HTMLElement).style.getPropertyValue("--hb-motion-share");
    expect(share(north)).toBe("1");
    expect(share(south)).toBe("0.75");
    // Every value keeps the room of the longest one the film writes ("190").
    expect((container.querySelector(".hb-motion-race") as HTMLElement).style.getPropertyValue("--hb-motion-value-ch")).toBe("3");
    // "cups" is a word: it is written once above the bars, and each row has its number alone.
    expect(north.querySelector(".hb-motion-value")?.textContent).toBe("120");
    expect(container.querySelector(".hb-motion-unit")?.textContent).toBe("cups");
    // East has no reading in January: it is not seen.
    expect(east.style.opacity).toBe("0");
    expect(container.querySelector(".hb-motion-race")?.getAttribute("aria-label")).toBe("Jan: North 120 cups, South 90 cups");
  });

  it("moves to where the slider is put: the bars change places and the time is said", () => {
    const { container } = draw(race);
    fireEvent.change(slider(container), { target: { value: "2" } });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Mar");
    const [north, south, east] = rows(container);
    expect(south.style.transform).toBe("translateY(20px)");
    expect(east.style.transform).toBe("translateY(50px)");
    expect(north.style.transform).toBe("translateY(80px)");
    expect(slider(container).getAttribute("aria-valuetext")).toBe("Mar");
    expect(screen.getByLabelText("Play again")).toBeTruthy();
    // Half-way between two frames it shows what lies between.
    fireEvent.change(slider(container), { target: { value: "0.5" } });
    expect(north.querySelector(".hb-motion-value")?.textContent).toBe("125");
    expect(east.style.opacity).toBe("0.5");
  });

  it("steps a frame at a time with the arrow keys, which stay with the film", () => {
    // Something around the film that listens for keys too, as a story does.
    const outer = vi.fn();
    const { container } = render(<div onKeyDown={outer}><Blocks blocks={readBlocks([race])} /></div>);
    fireEvent.keyDown(slider(container), { key: "ArrowRight" });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Feb");
    fireEvent.keyDown(slider(container), { key: "End" });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Mar");
    fireEvent.keyDown(slider(container), { key: "ArrowLeft" });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Feb");
    expect(outer).not.toHaveBeenCalled();
  });

  it("keeps a sign with each number, and writes no line above the bars", () => {
    const { container } = draw({ ...race, unit: "%" });
    expect(rows(container)[0].querySelector(".hb-motion-value")?.textContent).toBe("120%");
    expect(container.querySelector(".hb-motion-unit")).toBeNull();
    expect(rows(container)[0].style.transform).toBe("translateY(0px)");
  });

  it("plays to the end and stops there", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
    const { container } = draw(race);
    fireEvent.click(screen.getByLabelText("Play"));
    expect(screen.getByLabelText("Pause")).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1700); });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Feb");
    act(() => { vi.advanceTimersByTime(4000); });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Mar");
    expect(screen.getByLabelText("Play again")).toBeTruthy();
  });
});

describe("Motion: bubbles", () => {
  it("draws a bubble per item, named, on axes that say what they measure", () => {
    const { container } = draw(bubbles);
    expect(container.querySelectorAll(".hb-motion-bubble").length).toBe(2);
    const labels = Array.from(container.querySelectorAll(".hb-motion-label")).map((el) => el.textContent);
    expect(labels.sort()).toEqual(["North", "South"]);
    const names = Array.from(container.querySelectorAll(".hb-motion-axis-name")).map((el) => el.textContent);
    expect(names).toEqual(["Rating", "Price (₹)"]);
    expect(container.querySelector("svg text.hb-motion-stamp")?.textContent).toBe("2023");
    expect(screen.getByText("Tap a bubble to follow it.")).toBeTruthy();
  });

  it("follows a bubble that is tapped: its readings are written and its path is drawn", () => {
    const { container } = draw(bubbles);
    fireEvent.change(slider(container), { target: { value: "1" } });
    fireEvent.click(screen.getByLabelText("North: Price ₹140, Rating 4.3"));
    expect(container.querySelector(".hb-motion-readout")?.textContent).toBe("North · Price ₹140 · Rating 4.3 · Cups a day 300");
    expect(container.querySelector(".hb-motion-path")?.getAttribute("points")?.split(" ").length).toBe(3);
    const [first, second] = Array.from(container.querySelectorAll(".hb-motion-bubble")) as HTMLElement[];
    const faded = [first, second].find((el) => el.getAttribute("aria-pressed") === "false")!;
    expect(faded.style.opacity).toBe("0.3");
    // A second tap lets it go.
    fireEvent.click(screen.getByLabelText("North: Price ₹140, Rating 4.3"));
    expect(container.querySelector(".hb-motion-path")).toBeNull();
  });
});

describe("Motion in a story", () => {
  it("starts when its slide arrives, from the first frame", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
    const story = { type: "story", slides: [{ title: "First" }, { title: "The race", children: [race] }] };
    const { container } = render(<Blocks blocks={readBlocks([story])} />);
    act(() => { vi.advanceTimersByTime(2000); });
    // Its slide is not the one shown: it waits.
    expect(container.querySelector(".hb-motion-play")?.getAttribute("aria-label")).toBe("Play");
    fireEvent.click(screen.getByLabelText("Next slide"));
    act(() => { vi.advanceTimersByTime(600); });
    expect(container.querySelector(".hb-motion-play")?.getAttribute("aria-label")).toBe("Pause");
    act(() => { vi.advanceTimersByTime(6000); });
    expect(container.querySelector(".hb-motion-now")?.textContent).toBe("Mar");
  });
});
