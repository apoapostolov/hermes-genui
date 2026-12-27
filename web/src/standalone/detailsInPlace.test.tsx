// A board page may sit in a frame as tall as the board (height.ts), where a sheet pinned to the foot of the window
// would be pinned to the foot of the board. So a board page opens details in place, even at a phone's width.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StandaloneBoard } from "./StandaloneBoard";

/** A window as wide as a phone: the phone question answers yes. */
function onAPhone() {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(onAPhone);
afterEach(() => {
  cleanup();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const TRIPS = {
  type: "tiles",
  items: [
    { title: "Lakeside", value: "1 h 30 m", info: [{ type: "text", text: "A lake walk before breakfast." }] },
    { title: "Coast", value: "4 h", info: [{ type: "text", text: "A long empty beach." }] },
  ],
};

describe("details on a board page", () => {
  it("open in place on a phone, never as a sheet", () => {
    const { container } = render(<StandaloneBoard data={[TRIPS]} />);

    fireEvent.click(screen.getByRole("button", { name: "Look inside: Lakeside" }));

    expect(screen.getByText("A lake walk before breakfast.")).toBeTruthy();
    expect(container.querySelector(".hb-info-sheet")).toBeNull();
    expect(container.querySelector(".hb-info-peek")).not.toBeNull();
  });
});
