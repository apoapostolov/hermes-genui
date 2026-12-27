import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepKeys } from "./keys";

let frame: HTMLIFrameElement;
let stop: HTMLButtonElement;
let end: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  frame = document.body.appendChild(document.createElement("iframe"));
  stop = document.body.appendChild(document.createElement("button"));
  stop.focus();
  end = keepKeys(frame, () => stop.focus());
});
afterEach(() => {
  end();
  Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** What a click in the player, or Tab, does to the page. */
function intoFrame() {
  frame.focus();
  window.dispatchEvent(new Event("blur"));
  vi.runAllTimers();
}

describe("the keys while a video plays on a presented slide", () => {
  it("come back to the page after a click in the player", () => {
    intoFrame();
    expect(document.activeElement).toBe(stop);
  });

  it("stay in the player when Tab led there", () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    intoFrame();
    expect(document.activeElement).toBe(frame);
  });

  it("are the player's while it has the whole screen, and the page's again after", () => {
    Object.defineProperty(document, "fullscreenElement", { value: frame, configurable: true });
    document.dispatchEvent(new Event("fullscreenchange"));
    intoFrame();
    expect(document.activeElement).toBe(frame);
    Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
    document.dispatchEvent(new Event("fullscreenchange"));
    vi.runAllTimers();
    expect(document.activeElement).toBe(stop);
  });

  it("are left alone once the watching has ended, and when another window was opened", () => {
    window.dispatchEvent(new Event("blur"));
    vi.runAllTimers();
    expect(document.activeElement).toBe(stop);
    end();
    intoFrame();
    expect(document.activeElement).toBe(frame);
  });
});
