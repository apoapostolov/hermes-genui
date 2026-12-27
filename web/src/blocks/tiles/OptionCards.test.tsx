// Option cards: tiles that say what an option is worth weighing by (a figure, facts, a badge, the pick) are drawn as
// cards to compare. jsdom lays nothing out and has no window to ask, so a test that needs a phone says so, and one
// that needs the row's place gives the cards their lefts.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetBoards } from "../checklist/savedState";
import { Blocks } from "../../core/Blocks";
import { readBlocks } from "../../core/readBlocks";
import { RenderCapabilities } from "../../core/renderCapabilities";
import { drawWithActions as draw } from "../../core/testing";
import { actOf, cardAt } from "./Tiles";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});
beforeEach(() => forgetBoards());

/** The window is a phone's (and the reader asked for less motion, so a closed sheet is gone at once). */
function onAPhone() {
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
}

const text = (t: string) => ({ type: "text", text: t });
const trips = { type: "tiles", items: [
  { title: "Lonavala", subtitle: "Lakes and forts", icon: "leaf", value: "₹4,200", value_label: "per night", badge: "My pick",
    pick: true, facts: [{ label: "Drive", value: "2 h" }, { label: "Stay", value: "Cottage" }], run: "Plan the Lonavala trip" },
  { title: "Matheran", value: "2 h 40 m", badge: "Quietest", ask: "Tell me about Matheran" },
  { title: "Kashid", facts: [{ label: "Drive", value: "4 h" }] }] };
const cards = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>(".hb-opt"));

describe("option cards", () => {
  it("draws every tile of the block as a card to compare, none as a cover", () => {
    const { container } = draw([trips]);
    expect(container.querySelector(".hb-tiles")).toBeNull();
    expect(container.querySelector(".hb-tile")).toBeNull();
    expect(cards(container)).toHaveLength(3);
    const [first, second, third] = cards(container);
    expect(first.querySelector(".hb-opt-value")!.textContent).toBe("₹4,200");
    expect(first.querySelector(".hb-opt-value-label")!.textContent).toBe("per night");
    expect(first.querySelector(".hb-opt-title")!.textContent).toBe("Lonavala");
    expect(first.querySelector(".hb-opt-sub")!.textContent).toBe("Lakes and forts");
    expect(Array.from(first.querySelectorAll(".hb-opt-fact")).map((f) => f.textContent)).toEqual(["Drive2 h", "StayCottage"]);
    expect(first.querySelector(".hb-opt-name > svg")).not.toBeNull();  // its icon, beside the title
    expect(second.querySelector(".hb-opt-facts")).toBeNull();
    expect(third.querySelector(".hb-opt-value")).toBeNull();           // a card of the block without a figure
  });

  it("marks the recommended card: its badge solid, the others quiet", () => {
    const { container } = draw([trips]);
    const [first, second] = cards(container);
    expect(first.className).toContain("hb-opt-pick");
    expect(first.querySelector(".hb-opt-badge")!.className).toContain("hb-opt-badge-pick");
    expect(second.className).not.toContain("hb-opt-pick");
    expect(second.querySelector(".hb-opt-badge")!.className).toContain("hb-chip-plain");
  });

  it("gives a recommended card without badge words a tick, and puts a badge beside the title when there is no figure", () => {
    const { container } = draw([{ type: "tiles", items: [
      { title: "Kashid", pick: true, facts: [{ label: "Drive", value: "4 h" }] },
      { title: "Alibaug", badge: "Closest" }] }]);
    const [first, second] = cards(container);
    expect(screen.getByRole("img", { name: "Recommended" }).closest(".hb-opt")).toBe(first);
    expect(first.querySelector(".hb-opt-top")).toBeNull();
    expect(second.querySelector(".hb-opt-name .hb-opt-badge")!.textContent).toBe("Closest");
  });

  it("draws a block's figures at one size, the size its longest figure needs to fit beside the badge", () => {
    const sizesOf = (values: string[]) => {
      const { container } = draw([{ type: "tiles", items: values.map((value, i) => ({ title: `Trip ${i}`, value })) }]);
      const sizes = cards(container).map((c) => c.querySelector(".hb-opt-value")!.className);
      cleanup();
      return sizes;
    };
    expect(sizesOf(["₹4,200", "₹3,900"])).toEqual(["hb-opt-value", "hb-opt-value"]);
    expect(sizesOf(["4 h", "2 h 40 m"])).toEqual(["hb-opt-value hb-opt-value-long", "hb-opt-value hb-opt-value-long"]);
    expect(sizesOf(["₹1,24,000 / yr", "₹90"])).toEqual(
      ["hb-opt-value hb-opt-value-longer", "hb-opt-value hb-opt-value-longer"]);
  });

  it("draws a photo across the card's top, without a referrer, and hides one that fails to load", () => {
    const { container } = draw([{ type: "tiles", items: [
      { title: "Lonavala", value: "2 h", image: "https://x.example/l.jpg" }, { title: "Matheran", value: "3 h" }] }]);
    const img = container.querySelector(".hb-opt-photo img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("https://x.example/l.jpg");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    fireEvent.error(img);
    expect(container.querySelector(".hb-opt-photo")).toBeNull();
  });

  it("draws no photo where the host loads none", () => {
    const { container } = render(
      <RenderCapabilities.Provider value={{ externalResources: false, trackerManagement: true, chatActions: true }}>
        <Blocks blocks={readBlocks([{ type: "tiles", items: [
          { title: "Lonavala", value: "2 h", image: "https://x.example/l.jpg" }, { title: "Matheran", value: "3 h" }] }])} />
      </RenderCapabilities.Provider>,
    );
    expect(container.querySelector(".hb-opt-photo")).toBeNull();
  });
});

describe("a tap on an option card without details", () => {
  it("sends run and fills ask, and its foot row says the message", () => {
    const { container, send, fill } = draw([trips]);
    const [first, second] = cards(container);
    expect(first.tagName).toBe("BUTTON");
    expect(first.querySelector(".hb-opt-more-label")!.textContent).toBe("Plan the Lonavala trip");
    expect(first.getAttribute("title")).toBe("Plan the Lonavala trip");
    fireEvent.click(first);
    fireEvent.click(second);
    expect(send).toHaveBeenCalledWith("Plan the Lonavala trip");
    expect(fill).toHaveBeenCalledWith("Tell me about Matheran");
  });

  it("does nothing on a card with neither: a plain card, no foot row", () => {
    const { container, send, fill } = draw([trips]);
    const third = cards(container)[2];
    expect(third.tagName).toBe("DIV");
    expect(third.querySelector(".hb-opt-more")).toBeNull();
    fireEvent.click(third);
    expect(send).not.toHaveBeenCalled();
    expect(fill).not.toHaveBeenCalled();
  });

  it("is switched off where the host has no chat", () => {
    render(
      <RenderCapabilities.Provider value={{ externalResources: true, trackerManagement: true, chatActions: false }}>
        <Blocks blocks={readBlocks([trips])} />
      </RenderCapabilities.Provider>,
    );
    const card = screen.getByRole("button", { name: /Lonavala/ }) as HTMLButtonElement;
    expect(card.disabled).toBe(true);
    expect(card.getAttribute("title")).toBe("No chat here.");
  });

  it("cuts a long message between words for the foot row, and keeps it whole to send", () => {
    const long = "Plan a slow two-day trip to Lonavala with a lake walk and one fort, staying in a cottage";
    expect(actOf({ title: "L", run: long })).toEqual({ label: "Plan a slow two-day trip to Lonavala with…", run: long });
    expect(actOf({ title: "L", ask: "Compare with Matheran" })).toEqual({ label: "Compare with Matheran", ask: "Compare with Matheran" });
    expect(actOf({ title: "L" })).toBeUndefined();
  });
});

describe("an option card with details", () => {
  const withDetails = { type: "tiles", items: [
    { title: "Lonavala", value: "2 h", run: "Plan the Lonavala trip", info: [text("Lakes and forts.")] },
    { title: "Matheran", value: "3 h", info: [text("No cars.")] }] };

  it("opens them on a tap anywhere on the card, and sends nothing", () => {
    const { container, send } = draw([withDetails]);
    const first = cards(container)[0];
    expect(first.tagName).toBe("DIV");
    expect(container.querySelector(".hb-info-mark")).toBeNull();  // the card is the way in, not an ⓘ
    fireEvent.click(screen.getByText("Lonavala"));
    expect(screen.getByRole("region", { name: "Details: Lonavala" })).toBeTruthy();
    expect(screen.getByText("Lakes and forts.")).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it("has a Look inside button for the keyboard, which opens and shuts them once per press", () => {
    draw([withDetails]);
    const opener = screen.getByRole("button", { name: "Look inside: Lonavala" });
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: "Details: Lonavala" })).toBeTruthy();
    fireEvent.click(opener);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("places open details as a row of the grid right after their card", () => {
    const { container } = draw([withDetails]);
    fireEvent.click(screen.getByText("Lonavala"));
    const strip = container.querySelector(".hb-opts-strip")!;
    expect(Array.from(strip.children).map((c) => c.className)).toEqual(
      ["hb-opt hb-opt-open", "hb-info-peek-at", "hb-opt hb-opt-open"]);
  });

  it("moves the card's message into the details as their main button, which sends it and closes them", () => {
    const { send } = draw([withDetails]);
    fireEvent.click(screen.getByText("Lonavala"));
    const main = screen.getByRole("button", { name: /Plan the Lonavala trip/ });
    expect(main.className).toContain("hb-info-act");
    fireEvent.click(main);
    expect(send).toHaveBeenCalledWith("Plan the Lonavala trip");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("draws no main button for a card with nothing to send", () => {
    const { container } = draw([withDetails]);
    fireEvent.click(screen.getByText("Matheran"));
    expect(screen.getByRole("region", { name: "Details: Matheran" })).toBeTruthy();
    expect(container.querySelector(".hb-info-act")).toBeNull();
  });
});

describe("option cards on a phone", () => {
  it("sit in one row to swipe, with a dot for each card", () => {
    onAPhone();
    const { container } = draw([trips]);
    const row = container.querySelector(".hb-opts")!;
    expect(row.className).toBe("hb-opts hb-opts-row");
    expect(row.getAttribute("data-at")).toBe("0");
    expect(container.querySelectorAll(".hb-opts-dot")).toHaveLength(3);
    expect(container.querySelectorAll(".hb-opts-dot-on")).toHaveLength(1);
    expect(container.querySelector(".hb-opts-dots")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("stay a grid when the window is no phone, and a lone card never makes a row", () => {
    const wide = draw([trips]);
    expect(wide.container.querySelector(".hb-opts")!.className).toBe("hb-opts");
    expect(wide.container.querySelector(".hb-opts-dots")).toBeNull();
    wide.unmount();
    onAPhone();
    const { container } = render(<Blocks blocks={readBlocks([trips]).map((b: any) => ({ ...b, items: b.items.slice(0, 1) }))} />);
    expect(container.querySelector(".hb-opts")!.className).toBe("hb-opts");
  });

  it("move the long dot to the card the row rests on as it is swiped", () => {
    onAPhone();
    const { container } = draw([trips]);
    const strip = container.querySelector(".hb-opts-strip") as HTMLElement;
    cards(container).forEach((card, i) => Object.defineProperty(card, "offsetLeft", { configurable: true, value: 16 + i * 314 }));
    Object.defineProperty(strip, "scrollWidth", { configurable: true, value: 930 });
    Object.defineProperty(strip, "clientWidth", { configurable: true, value: 390 });
    const swipeTo = (left: number) => {
      strip.scrollLeft = left;
      fireEvent.scroll(strip);
    };
    const on = () => Array.from(container.querySelectorAll(".hb-opts-dot")).findIndex((d) => d.className.includes("hb-opts-dot-on"));
    swipeTo(300);
    expect(on()).toBe(1);
    expect(container.querySelector(".hb-opts")!.getAttribute("data-at")).toBe("1");
    swipeTo(540);  // the end of the row: the last card rests at the right edge
    expect(on()).toBe(2);
    swipeTo(10);
    expect(on()).toBe(0);
  });

  it("keeps a dot lit when a live update leaves fewer cards than the row had been swiped past", () => {
    onAPhone();
    const view = render(<Blocks blocks={readBlocks([trips])} />);
    const strip = view.container.querySelector(".hb-opts-strip") as HTMLElement;
    cards(view.container).forEach((card, i) => Object.defineProperty(card, "offsetLeft", { configurable: true, value: 16 + i * 314 }));
    Object.defineProperty(strip, "scrollWidth", { configurable: true, value: 930 });
    Object.defineProperty(strip, "clientWidth", { configurable: true, value: 390 });
    strip.scrollLeft = 540;
    fireEvent.scroll(strip);  // resting on the third card
    const two = { ...trips, items: trips.items.slice(0, 2) };
    view.rerender(<Blocks blocks={readBlocks([two])} />);
    expect(view.container.querySelectorAll(".hb-opts-dot")).toHaveLength(2);
    expect(view.container.querySelectorAll(".hb-opts-dot-on")).toHaveLength(1);
    expect(view.container.querySelector(".hb-opts")!.getAttribute("data-at")).toBe("1");
  });

  it("says which card a row rests on", () => {
    expect(cardAt(300, [0, 314, 628], 540)).toBe(1);
    expect(cardAt(540, [0, 314, 628], 540)).toBe(2);
    // Two cards show at once: the row's end is nearest the middle card's left edge, and it rests on the last.
    expect(cardAt(350, [0, 330, 660], 350)).toBe(2);
    expect(cardAt(330, [0, 330, 660], 350)).toBe(1);
    expect(cardAt(20, [0, 314, 628], 540)).toBe(0);
    expect(cardAt(0, [0], 0)).toBe(0);
    expect(cardAt(0, [], 0)).toBe(0);
  });

  it("open a card's details as a sheet", () => {
    onAPhone();
    draw([{ type: "tiles", items: [
      { title: "Lonavala", value: "2 h", info: [text("Lakes and forts.")] }, { title: "Matheran", value: "3 h" }] }]);
    fireEvent.click(screen.getByText("Lonavala"));
    expect(screen.getByRole("dialog", { name: "Lonavala" })).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("put details a host shows inline after the row, never between the cards", () => {
    onAPhone();
    const { container } = render(
      <RenderCapabilities.Provider value={{ externalResources: true, trackerManagement: true, chatActions: true, detailSheet: false }}>
        <Blocks blocks={readBlocks([{ type: "tiles", items: [
          { title: "Lonavala", value: "2 h", info: [text("Lakes and forts.")] }, { title: "Matheran", value: "3 h" }] }])} />
      </RenderCapabilities.Provider>,
    );
    act(() => { fireEvent.click(screen.getByText("Lonavala")); });
    expect(screen.getByRole("region", { name: "Details: Lonavala" })).toBeTruthy();
    expect(container.querySelector(".hb-opts-strip .hb-info-peek")).toBeNull();
    expect(container.querySelector(".hb-opts > .hb-info-peeks .hb-info-peek")).not.toBeNull();
    // strip, then the dots, then the details' place
    expect(Array.from(container.querySelector(".hb-opts")!.children).map((c) => c.className)).toEqual(
      ["hb-opts-strip", "hb-opts-dots", "hb-info-peeks"]);
  });
});

describe("tiles that are not options", () => {
  it("stay cover cards, with their tap and their ⓘ as before", () => {
    const { container, send } = draw([{ type: "tiles", items: [
      { title: "Kyoto", subtitle: "Temples", run: "Plan Kyoto", info: [text("Old capital.")] }, { title: "Nara", run: "Plan Nara" }] }]);
    expect(container.querySelector(".hb-opts")).toBeNull();
    expect(container.querySelectorAll(".hb-tile")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /^Kyoto/ }));
    expect(send).toHaveBeenCalledWith("Plan Kyoto");                 // the tile's own tap still sends
    expect(screen.getByRole("button", { name: "Details: Kyoto" })).toBeTruthy();
  });
});
