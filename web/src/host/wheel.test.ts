import { afterEach, describe, expect, it } from "vitest";
import { passVerticalWheel } from "./wheel";

// jsdom has no layout, so each box says how big it is and what it scrolls.
function box(el: HTMLElement, size: { sw?: number; cw?: number; sh?: number; ch?: number }, style: Partial<CSSStyleDeclaration> = {}) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: size.sw ?? 100 });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: size.cw ?? 100 });
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: size.sh ?? 100 });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: size.ch ?? 100 });
  Object.assign(el.style, style);
  return el;
}

/** A chat that scrolls, holding a board with a sideways photo strip and a table that scrolls down on its own. */
function chat() {
  document.body.innerHTML = `
    <div id="chat"><div class="hb-blocks" id="board">
      <div id="strip"><img id="photo"></div>
      <div id="table"><span id="cell">x</span></div>
    </div></div>`;
  const $ = (id: string) => document.getElementById(id)!;
  box($("chat"), { sh: 5000, ch: 600 }, { overflowY: "auto" });
  box($("board"), {});
  box($("strip"), { sw: 1800, cw: 700 }, { overflowX: "auto", overflowY: "hidden" });
  box($("table"), { sh: 1100, ch: 520 }, { overflow: "auto" });
  return { page: $("chat"), board: $("board"), photo: $("photo"), cell: $("cell") };
}

function wheel(target: Element, init: WheelEventInit): WheelEvent {
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, "target", { value: target });
  return event;
}

afterEach(() => { document.body.innerHTML = ""; });

describe("passVerticalWheel", () => {
  it("hands a downward swipe over a sideways strip to the chat", () => {
    const { page, board, photo } = chat();
    const event = wheel(photo, { deltaY: 40, deltaX: 6 });
    passVerticalWheel(event, board);
    expect(page.scrollTop).toBe(40);
    expect(event.defaultPrevented).toBe(true);
  });

  it("never moves the chat behind a layer over the page (a details sheet)", () => {
    const { page, board } = chat();
    // A sheet: a fixed layer inside the board, holding a sideways table, with nothing in it that scrolls down.
    board.insertAdjacentHTML("beforeend", `<div id="layer"><div id="wide"><span id="word">x</span></div></div>`);
    const $ = (id: string) => document.getElementById(id)!;
    box($("layer"), {}, { position: "fixed" });
    box($("wide"), { sw: 900, cw: 300 }, { overflowX: "auto", overflowY: "hidden" });
    const event = wheel($("word"), { deltaY: 40, deltaX: 2 });
    passVerticalWheel(event, board);
    expect(page.scrollTop).toBe(0);
  });

  it("leaves a sideways swipe to the strip", () => {
    const { page, board, photo } = chat();
    const event = wheel(photo, { deltaY: 3, deltaX: 30 });
    passVerticalWheel(event, board);
    expect(page.scrollTop).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });

  it("leaves a box that scrolls down on its own (a long table) to the browser", () => {
    const { page, board, cell } = chat();
    const event = wheel(cell, { deltaY: 40 });
    passVerticalWheel(event, board);
    expect(page.scrollTop).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });

  it("leaves pinch-zoom (ctrl + wheel) and plain text alone", () => {
    const { page, board, photo } = chat();
    const pinch = wheel(photo, { deltaY: 40, ctrlKey: true });
    passVerticalWheel(pinch, board);
    const text = wheel(board, { deltaY: 40 });
    passVerticalWheel(text, board);
    expect(page.scrollTop).toBe(0);
    expect(pinch.defaultPrevented || text.defaultPrevented).toBe(false);
  });

  it("counts a line-mode wheel in lines", () => {
    const { page, board, photo } = chat();
    passVerticalWheel(wheel(photo, { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE }), board);
    expect(page.scrollTop).toBe(48);
  });

  it("moves the chat once when the same wheel reaches two nested boards", () => {
    const { page, board, photo } = chat();
    const event = wheel(photo, { deltaY: 40 });
    passVerticalWheel(event, board);
    passVerticalWheel(event, page);
    expect(page.scrollTop).toBe(40);
  });

  it("lets the swipe go when the chat is already at its end", () => {
    const { page, board, photo } = chat();
    page.scrollTop = 4400;  // 5000 - 600: the bottom
    const event = wheel(photo, { deltaY: 40 });
    passVerticalWheel(event, board);
    expect(event.defaultPrevented).toBe(false);
  });
});
