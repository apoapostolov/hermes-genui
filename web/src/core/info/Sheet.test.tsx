// The sheet (for phones): on a window at most 640px wide, details rise from the bottom of the screen. jsdom has no
// window to ask, so every test says whether the window is a phone's and whether the reader asked for less motion
// (`calm`: then a closed sheet is gone at once, with no slide to wait for).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlockActions, type Actions, type SendResult } from "../../host/actions";
import { Blocks } from "../Blocks";
import { popLayer, pushLayer } from "../overlays";
import { readBlocks } from "../readBlocks";
import { RenderCapabilities } from "../renderCapabilities";
import { actToDraw } from "./InfoContent";
import { modeFor } from "./InfoBoard";
import { dragCloses, holdsSwipe, scrollForKey, SHEET_LEAVE_MS, speedAtRelease } from "./InfoSheet";

let phone = true;
let calm = true;
let phoneChanged: (() => void)[] = [];

beforeEach(() => {
  phone = true;
  calm = true;
  phoneChanged = [];
  window.matchMedia = vi.fn((query: string) => {
    const motion = query.includes("reduce");
    return {
      get matches() { return motion ? calm : phone; },
      addEventListener: (_: string, cb: () => void) => { if (!motion) phoneChanged.push(cb); },
      removeEventListener: () => {},
    };
  }) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const text = (t: string) => ({ type: "text", text: t });
const noted = (t: string, info: unknown[], title = "Hours") => ({ type: "callout", text: t, info, info_title: title });
const draw = (blocks: unknown[]) => render(<Blocks blocks={readBlocks(blocks)} />);
const theMark = () => screen.getByRole("button", { name: /^Details/ });
const sheet = () => screen.queryByRole("dialog");
const layer = () => document.querySelector(".hb-info-sheet-layer") as HTMLElement | null;

/** A pointer event at height `y`, `at` ms after the finger came down: the sheet reads both to follow a finger and
 *  to tell a flick. (Times start at 1000: React reads a time stamp of 0 as "none" and uses the clock.) */
function pointer(type: string, target: Element, y: number, at: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "timeStamp", { value: 1000 + at });
  fireEvent(target, event);
}

describe("how details open", () => {
  it("says a sheet on a phone, else the panel on a wide board and the peek on a narrow one", () => {
    expect(modeFor(true, 380)).toBe("sheet");
    expect(modeFor(true, 900)).toBe("sheet");
    expect(modeFor(false, 900)).toBe("panel");
    expect(modeFor(false, 420)).toBe("peek");
  });
});

describe("on a phone", () => {
  it("opens the details as a modal dialog at the foot of the screen, with focus on its title", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    const dialog = screen.getByRole("dialog", { name: "Hours" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.className).toBe("hb-info-sheet");
    expect(dialog.parentElement).toBe(layer());
    expect(layer()!.parentElement!.className).toBe("hb-blocks");  // a child of the board root, never inside an item
    expect(screen.getByText("Open 9–5")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByText("Hours"));
    expect(screen.queryByRole("region")).toBeNull();  // no inline peek as well
    expect(theMark().getAttribute("aria-expanded")).toBe("true");
  });

  it("closes on ✕ and hands focus back to the ⓘ", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(theMark());
    expect(theMark().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on a tap on the dim, never on a tap inside the sheet", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    fireEvent.click(screen.getByText("Open 9–5"));
    expect(sheet()).not.toBeNull();
    fireEvent.click(layer()!);
    expect(sheet()).toBeNull();
  });

  it("closes on Esc, but leaves Esc to a layer opened over it", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    const above = pushLayer();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(sheet()).not.toBeNull();
    popLayer(above);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(sheet()).toBeNull();
  });

  it("keeps Tab inside the sheet", () => {
    draw([noted("Hello", [text("Open 9–5"), { type: "button", label: "Call them", run: "Call the office" }])]);
    fireEvent.click(theMark());
    const close = screen.getByRole("button", { name: "Close details" });
    const last = screen.getByRole("button", { name: /Call them/ });
    // Focus starts on the title: Shift+Tab from there goes to the last control, not out to the page behind.
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("passes over a control that is not on screen when it keeps Tab inside", () => {
    draw([noted("Hello", [text("Open 9–5"), { type: "button", label: "Call them", run: "Call the office" }])]);
    fireEvent.click(theMark());
    const close = screen.getByRole("button", { name: "Close details" });
    const folded = screen.getByRole("button", { name: /Call them/ });
    // The browser says the last control is not drawn (inside a closed fold, say): ✕ is then the only stop.
    (folded as unknown as { checkVisibility: () => boolean }).checkVisibility = () => false;
    (close as unknown as { checkVisibility: () => boolean }).checkVisibility = () => true;
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });  // from the title, backwards
    expect(document.activeElement).toBe(close);
  });

  it("opens one sheet at a time, and a new one for new details", () => {
    draw([noted("First", [text("One")], "A"), noted("Second", [text("Two")], "B")]);
    const marks = screen.getAllByRole("button", { name: /^Details/ });
    fireEvent.click(marks[0]);
    expect(screen.getByRole("dialog", { name: "A" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    fireEvent.click(marks[1]);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "B" })).toBeTruthy();
  });

  it("shows the item's new details when a live update changes them", () => {
    const view = draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    view.rerender(<Blocks blocks={readBlocks([noted("Hello", [text("Closed today")], "Today")])} />);
    expect(screen.getByRole("dialog", { name: "Today" })).toBeTruthy();
    expect(screen.getByText("Closed today")).toBeTruthy();
  });

  it("closes when a live update takes its item off the board", () => {
    const view = draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    view.rerender(<Blocks blocks={readBlocks([text("Replaced")])} />);
    expect(sheet()).toBeNull();
  });
});

describe("the sheet leaving", () => {
  it("stays drawn while it slides away, out of the way of readers, then goes", () => {
    calm = false;
    vi.useFakeTimers();
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    expect(layer()!.hasAttribute("data-leaving")).toBe(true);
    expect(layer()!.getAttribute("aria-hidden")).toBe("true");
    expect(document.activeElement).toBe(theMark());  // focus is back at once, not after the slide
    act(() => { vi.advanceTimersByTime(SHEET_LEAVE_MS - 1); });
    expect(layer()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(layer()).toBeNull();
  });

  it("gives its keys back at once: Esc while it leaves does not reach it again", () => {
    calm = false;
    vi.useFakeTimers();
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    fireEvent.keyDown(window, { key: "Escape" });
    const under = pushLayer();  // whatever opens next owns the keys
    fireEvent.keyDown(window, { key: "Escape" });
    popLayer(under);
    act(() => { vi.advanceTimersByTime(SHEET_LEAVE_MS); });
    expect(layer()).toBeNull();
  });

  it("opening again while it leaves draws a fresh sheet", () => {
    calm = false;
    vi.useFakeTimers();
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    fireEvent.click(theMark());
    expect(layer()!.hasAttribute("data-leaving")).toBe(false);
    act(() => { vi.advanceTimersByTime(SHEET_LEAVE_MS * 2); });
    expect(screen.getByRole("dialog", { name: "Hours" })).toBeTruthy();  // the old timer took nothing away
  });
});

describe("a pull on the sheet's head", () => {
  const open = () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    return { dialog: screen.getByRole("dialog") as HTMLElement, head: screen.getByText("Hours") };
  };

  it("follows the finger, and closes when pulled far", () => {
    const { dialog, head } = open();
    pointer("pointerdown", head, 400, 0);
    pointer("pointermove", head, 520, 400);
    expect(dialog.style.transform).toBe("translateY(120px)");
    expect(dialog.style.transition).toBe("none");
    pointer("pointerup", head, 520, 800);
    expect(sheet()).toBeNull();
  });

  it("closes on a short quick flick", () => {
    const { head } = open();
    pointer("pointerdown", head, 400, 0);
    pointer("pointermove", head, 440, 40);  // 40px in 40ms
    pointer("pointerup", head, 440, 45);
    expect(sheet()).toBeNull();
  });

  it("is no flick when the finger rests before it lets go", () => {
    const { head } = open();
    pointer("pointerdown", head, 400, 0);
    pointer("pointermove", head, 430, 20);   // 30px in 20ms: fast …
    pointer("pointerup", head, 430, 1020);   // … then a second of holding still
    expect(sheet()).not.toBeNull();
  });

  it("forgets the finger's speed once it has rested", () => {
    expect(speedAtRelease(0.9, 12)).toBe(0.9);
    expect(speedAtRelease(0.9, 400)).toBe(0);
  });

  it("settles back when let go early", () => {
    const { dialog, head } = open();
    pointer("pointerdown", head, 400, 0);
    pointer("pointermove", head, 430, 600);  // 30px, slowly
    pointer("pointerup", head, 430, 1200);
    expect(sheet()).not.toBeNull();
    expect(dialog.style.transform).toBe("");
    expect(dialog.style.transition).toBe("");
  });

  it("never moves the sheet up past where it rests", () => {
    const { dialog, head } = open();
    pointer("pointerdown", head, 400, 0);
    pointer("pointermove", head, 300, 100);
    expect(dialog.style.transform).toBe("translateY(0px)");
  });

  it("leaves a tap on ✕ and a drag on the details alone", () => {
    const { dialog } = open();
    const body = screen.getByText("Open 9–5");
    pointer("pointerdown", body, 400, 0);
    pointer("pointermove", body, 600, 100);
    expect(dialog.style.transform).toBe("");
    const close = screen.getByRole("button", { name: "Close details" });
    pointer("pointerdown", close, 400, 0);
    pointer("pointermove", close, 600, 100);
    expect(dialog.style.transform).toBe("");
  });

  it("says when a pull closes", () => {
    expect(dragCloses(150, 0, 600)).toBe(true);
    expect(dragCloses(40, 0.9, 600)).toBe(true);
    expect(dragCloses(40, 0.1, 600)).toBe(false);
    expect(dragCloses(10, 2, 600)).toBe(false);
    expect(dragCloses(0, 0, 90)).toBe(false);
    expect(dragCloses(60, 0, 120)).toBe(true);
  });
});

describe("the chat behind the sheet", () => {
  it("takes no swipe: only a part of the sheet that can scroll keeps its own", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    const body = document.querySelector(".hb-info-sheet > .hb-info-body") as HTMLElement;
    const words = screen.getByText("Open 9–5");
    expect(holdsSwipe(words, layer()!, "y")).toBe(false);  // details that fit: nothing to scroll
    body.style.overflowY = "auto";
    Object.defineProperty(body, "scrollHeight", { configurable: true, value: 400 });
    Object.defineProperty(body, "clientHeight", { configurable: true, value: 400 });
    expect(holdsSwipe(words, layer()!, "y")).toBe(false);  // a box that could scroll, with nothing more to show
    Object.defineProperty(body, "scrollHeight", { configurable: true, value: 900 });
    expect(holdsSwipe(words, layer()!, "y")).toBe(true);   // long details scroll themselves
    expect(holdsSwipe(layer(), layer()!, "y")).toBe(false);  // the dim
  });

  it("keeps a swipe only for a part that scrolls the way the swipe goes", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    // A wide table inside details that fit: it scrolls sideways, and nothing in the sheet scrolls down.
    const wide = screen.getByText("Open 9–5");
    wide.style.overflowX = "auto";
    Object.defineProperty(wide, "scrollWidth", { configurable: true, value: 900 });
    Object.defineProperty(wide, "clientWidth", { configurable: true, value: 300 });
    expect(holdsSwipe(wide, layer()!, "x")).toBe(true);
    expect(holdsSwipe(wide, layer()!, "y")).toBe(false);

    const down = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 40, deltaX: 4 });
    wide.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);     // it would have moved the chat behind
    const across = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 3, deltaX: 40 });
    wide.dispatchEvent(across);
    expect(across.defaultPrevented).toBe(false);  // the table's own

    const touch = (type: string, x: number, y: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: [{ clientX: x, clientY: y }] });
      wide.dispatchEvent(event);
      return event;
    };
    touch("touchstart", 100, 300);
    expect(touch("touchmove", 103, 260).defaultPrevented).toBe(true);   // a swipe up: nothing here scrolls that way
    touch("touchstart", 100, 300);
    expect(touch("touchmove", 60, 297).defaultPrevented).toBe(false);   // a swipe across: the table's own
  });

  it("stops a swipe on the dim from reaching the page", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    const move = new Event("touchmove", { bubbles: true, cancelable: true });
    layer()!.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
    const wheel = new Event("wheel", { bubbles: true, cancelable: true });
    screen.getByText("Open 9–5").dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
  });
});

describe("the keys that scroll", () => {
  const open = () => {
    draw([noted("Hello", [text("Open 9–5"), { type: "button", label: "Call them", run: "Call the office" }])]);
    fireEvent.click(theMark());
    const body = document.querySelector(".hb-info-sheet .hb-info-body") as HTMLElement;
    Object.defineProperty(body, "clientHeight", { configurable: true, value: 400 });
    Object.defineProperty(body, "scrollHeight", { configurable: true, value: 2000 });
    return body;
  };
  const press = (key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  };

  it("move the details, never the chat behind, while focus is on the sheet's head", () => {
    const body = open();  // focus starts on the title, which sits outside the part that scrolls
    expect(press("PageDown").defaultPrevented).toBe(true);
    expect(body.scrollTop).toBe(360);
    press(" ");
    expect(body.scrollTop).toBe(720);
    press(" ", { shiftKey: true });
    expect(body.scrollTop).toBe(360);
    press("ArrowDown");
    expect(body.scrollTop).toBe(400);
    press("End");
    expect(body.scrollTop).toBe(1600);
    press("Home");
    expect(body.scrollTop).toBe(0);
  });

  it("leave Space on ✕ a press of ✕, and every key inside the details to the browser", () => {
    const body = open();
    screen.getByRole("button", { name: "Close details" }).focus();
    expect(press(" ").defaultPrevented).toBe(false);
    screen.getByRole("button", { name: /Call them/ }).focus();
    expect(press("PageDown").defaultPrevented).toBe(false);
    expect(body.scrollTop).toBe(0);
  });

  it("say how far each one moves them", () => {
    expect(scrollForKey("PageDown", false, 400)).toBe(360);
    expect(scrollForKey(" ", false, 400)).toBe(360);
    expect(scrollForKey(" ", true, 400)).toBe(-360);
    expect(scrollForKey("PageUp", false, 400)).toBe(-360);
    expect(scrollForKey("ArrowDown", false, 400)).toBe(40);
    expect(scrollForKey("ArrowUp", false, 400)).toBe(-40);
    expect(scrollForKey("End", false, 400)).toBe(Infinity);
    expect(scrollForKey("Home", false, 400)).toBe(-Infinity);
    expect(scrollForKey("a", false, 400)).toBeNull();
  });
});

describe("where a sheet is not right", () => {
  it("keeps the inline peek on a window wider than a phone", () => {
    phone = false;
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    expect(sheet()).toBeNull();
    expect(screen.getByRole("region", { name: "Details: Hours" })).toBeTruthy();
  });

  it("keeps the inline peek when the host says its page has no screen foot to rise from", () => {
    render(
      <RenderCapabilities.Provider value={{ externalResources: true, trackerManagement: true, chatActions: true, detailSheet: false }}>
        <Blocks blocks={readBlocks([noted("Hello", [text("Open 9–5")])])} />
      </RenderCapabilities.Provider>,
    );
    fireEvent.click(theMark());
    expect(sheet()).toBeNull();
    expect(screen.getByRole("region", { name: "Details: Hours" })).toBeTruthy();
  });

  it("turns an open sheet into the peek when the phone is turned past a phone's width, and back", () => {
    draw([noted("Hello", [text("Open 9–5")])]);
    fireEvent.click(theMark());
    expect(sheet()).not.toBeNull();
    phone = false;
    act(() => phoneChanged.forEach((cb) => cb()));
    expect(sheet()).toBeNull();
    expect(screen.getByRole("region", { name: "Details: Hours" })).toBeTruthy();
    phone = true;
    act(() => phoneChanged.forEach((cb) => cb()));
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Hours" })).toBeTruthy();
  });
});

describe("the details' main button", () => {
  const act1 = { label: "Book it", run: "Book the cottage" };

  it("is left out when the details already hold a button that sends the same message", () => {
    const twice = readBlocks([text("Nice"), { type: "button", label: "Book", run: "Book the cottage" }]);
    const inRow = readBlocks([{ type: "actions", items: [{ label: "Book", run: "Book the cottage" }, { label: "Skip", run: "Skip it" }] }]);
    expect(actToDraw(act1, twice)).toBeUndefined();
    expect(actToDraw(act1, inRow)).toBeUndefined();
    expect(actToDraw(act1, readBlocks([text("Nice")]))).toBe(act1);
    expect(actToDraw(undefined, twice)).toBeUndefined();
    const ask = { label: "Ask about it", ask: "Book the cottage" };  // fills, never sends: no button repeats it
    expect(actToDraw(ask, twice)).toBe(ask);
  });

  it("is left out when the details already hold a button that reads the same", () => {
    // What a model wrote when asked for "a button to book it": the same words on the card and in its details.
    const card = { label: "Book Landour", run: "Book Landour" };
    const inDetails = readBlocks([text("Nice"), { type: "button", label: "Book Landour", run: "Book Landour for the weekend" }]);
    expect(actToDraw(card, inDetails)).toBeUndefined();
    const inRow = readBlocks([{ type: "actions", items: [{ label: "book  landour", run: "Go ahead" }, { label: "Skip", run: "Skip it" }] }]);
    expect(actToDraw(card, inRow)).toBeUndefined();
    const fills = { label: "Book Landour", ask: "Book Landour" };  // a card that fills the composer reads the same too
    expect(actToDraw(fills, inDetails)).toBeUndefined();
    expect(actToDraw(card, readBlocks([{ type: "button", label: "Call them", run: "Call the stay" }]))).toBe(card);
  });
});

// Option cards hand their sheet the card's action and headline (blocks/tiles): drawn here end to end.
describe("an option card's sheet", () => {
  const cards = { type: "tiles", items: [
    { title: "Lonavala", value: "2 h", value_label: "by road", badge: "My pick", pick: true,
      facts: [{ label: "Stay", value: "Cottage" }], run: "Plan the Lonavala trip", info: [text("Lakes and forts.")] },
    { title: "Matheran", value: "3 h", ask: "Tell me about Matheran", info: [text("No cars.")] },
  ] };
  const drawCards = () => {
    const actions: Actions = { send: vi.fn(async (): Promise<SendResult> => "sent"), fill: vi.fn() };
    render(<BlockActions.Provider value={actions}><Blocks blocks={readBlocks([cards])} /></BlockActions.Provider>);
    return actions;
  };

  it("says the card's figure and badge first, and sends the card's message from its main button", () => {
    const { send } = drawCards();
    fireEvent.click(screen.getByText("Lonavala"));
    const dialog = screen.getByRole("dialog", { name: "Lonavala" });
    expect(dialog.querySelector(".hb-info-sum-value")!.textContent).toBe("2 h");
    expect(dialog.querySelector(".hb-info-sum-label")!.textContent).toBe("by road");
    expect(dialog.querySelector(".hb-opt-badge-pick")!.textContent).toBe("My pick");
    expect(send).not.toHaveBeenCalled();  // the tap on the card only opened it
    fireEvent.click(screen.getByRole("button", { name: /Plan the Lonavala trip/ }));
    expect(send).toHaveBeenCalledWith("Plan the Lonavala trip");
    expect(sheet()).toBeNull();
  });

  it("fills the composer from the main button of a card that asks", () => {
    const { fill, send } = drawCards();
    fireEvent.click(screen.getByText("Matheran"));
    fireEvent.click(screen.getByRole("button", { name: /Tell me about Matheran/ }));
    expect(fill).toHaveBeenCalledWith("Tell me about Matheran");
    expect(send).not.toHaveBeenCalled();
    expect(sheet()).toBeNull();
  });

  it("hands focus back to the card's Look inside button", () => {
    drawCards();
    const opener = screen.getByRole("button", { name: "Look inside: Lonavala" });
    fireEvent.click(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("false");
  });
});
