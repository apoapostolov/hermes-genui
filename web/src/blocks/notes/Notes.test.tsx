import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Blocks } from "../../core/Blocks";
import { readBlocks } from "../../core/readBlocks";
import { BlockActions } from "../../host/actions";
import { forgetBoards } from "../checklist/savedState";
import { Notes } from "./Notes";
import type { NotesBlock } from "./read";

afterEach(cleanup);

const notes = { type: "notes", title: "First principles", intro: "Most people **copy**.", sections: [
  { title: "Copying", text: "It is fast.\n\nIt hides the reasons.", rule: "Check the reasons." },
  { title: "Reasoning", text: "Start from facts.", children: [{ type: "callout", text: "Facts first." }] }] };
const draw = (block: unknown) => render(<Blocks blocks={readBlocks([block])} />);

describe("Notes", () => {
  it("sets a title, an opening paragraph and numbered sections", () => {
    const { container } = draw(notes);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("First principles");
    const intro = container.querySelector(".hb-notes-intro");
    expect(intro?.textContent).toBe("Most people copy.");
    expect(intro?.querySelector("strong")?.textContent).toBe("copy");
    const headings = Array.from(container.querySelectorAll(".hb-notes-heading"));
    expect(headings.map((heading) => heading.textContent)).toEqual(["1Copying", "2Reasoning"]);
    // The number is for the eye: a screen reader is told the title alone.
    expect(headings[0].querySelector(".hb-notes-number")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("writes each paragraph on its own, and the rule in its box", () => {
    const { container } = draw(notes);
    const first = container.querySelectorAll(".hb-notes-section")[0];
    expect(Array.from(first.querySelectorAll(".hb-notes-text")).map((p) => p.textContent)).toEqual(["It is fast.", "It hides the reasons."]);
    expect(first.querySelector(".hb-notes-rule-name")?.textContent).toBe("Remember");
    expect(first.querySelector(".hb-notes-rule-text")?.textContent).toBe("Check the reasons.");
    expect(container.querySelectorAll(".hb-notes-rule").length).toBe(1);
  });

  it("draws a section's figure as the block it is, inside the text", () => {
    const { container } = draw(notes);
    const second = container.querySelectorAll(".hb-notes-section")[1];
    expect(second.querySelector(".hb-notes-figure")?.textContent).toContain("Facts first.");
    expect(container.querySelectorAll(".hb-notes-figure").length).toBe(1);
  });

  it("opens on a cover: the title, the line under it, and its picture when it has one", () => {
    const { container } = draw({ ...notes, by: "A short guide", cover: { type: "image", url: "https://x.example/a.jpg", caption: "c" } });
    const front = container.querySelector(".hb-notes-front");
    expect(front?.querySelector(".hb-notes-front-title")?.textContent).toBe("First principles");
    expect(front?.querySelector(".hb-notes-front-by")?.textContent).toBe("A short guide");
    expect(front?.querySelector(".hb-notes-front-picture img")?.getAttribute("src")).toBe("https://x.example/a.jpg");
    // The cover comes before the opening page, and the title is a heading once.
    expect(front?.nextElementSibling?.className).toBe("hb-notes-cover");
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBe(1);
    const bare = draw(notes).container.querySelector(".hb-notes-front");
    expect(bare?.querySelector(".hb-notes-front-picture")).toBeNull();
    expect(bare?.querySelector(".hb-notes-front-by")).toBeNull();
  });

  it("gives a picture a page of its own after its chapter's text, and leaves any other figure in the text", () => {
    const withPhoto = { ...notes, sections: [
      { title: "Copying", text: "It is fast.", rule: "Check the reasons.", children: [{ type: "image", url: "https://x.example/a.jpg" }] },
      notes.sections[1]] };
    const { container } = draw(withPhoto);
    const [first, second] = Array.from(container.querySelectorAll(".hb-notes-section"));
    const plate = first.querySelector(".hb-notes-plate");
    expect(plate?.querySelector("img")).not.toBeNull();
    // The plate is the chapter's last part: after its rule.
    expect(first.lastElementChild).toBe(plate);
    expect(second.querySelector(".hb-notes-figure")?.classList.contains("hb-notes-plate")).toBe(false);
  });

  it("sets figures between the paragraphs, and gives a film of numbers a page of its own at the chapter's end", () => {
    const race = { type: "motion", kind: "race", items: ["A", "B"], frames: [{ label: "1", values: [1, 2] }, { label: "2", values: [3, 2] }] };
    const rich = { ...notes, sections: [{ title: "Copying", text: "One.\n\nTwo.", rule: "R.", children: [
      race, { type: "callout", text: "First." }, { type: "callout", text: "Second." }] }, notes.sections[1]] };
    const { container } = draw(rich);
    const parts = Array.from(container.querySelectorAll(".hb-notes-section")[0].children).slice(1);
    expect(parts.map((part) => part.getAttribute("data-kind") ?? part.textContent)).toEqual(["One.", "callout", "Two.", "callout", "RememberR.", "motion"]);
    expect(parts[5].classList.contains("hb-notes-plate")).toBe(true);
  });

  it("is a note without an opening or a rule too", () => {
    const { container } = draw({ type: "notes", title: "Bare", sections: [{ title: "A", text: "One." }, { title: "B", text: "Two." }] });
    expect(container.querySelector(".hb-notes-intro")).toBeNull();
    expect(container.querySelectorAll(".hb-notes-section").length).toBe(2);
  });

  it("opens on a cover with the contents, and says which page it is on", () => {
    const { container } = draw(notes);
    const entries = Array.from(container.querySelectorAll(".hb-notes-contents .hb-notes-entry"));
    expect(entries.map((entry) => entry.textContent)).toEqual(["1Copying", "2Reasoning"]);
    expect(container.querySelector(".hb-notes-cover .hb-notes-title")).not.toBeNull();
    // Nothing is measured in a test: one page, with nowhere to turn to.
    expect(container.querySelector(".hb-notes")?.getAttribute("data-at")).toBe("0");
    expect(container.querySelector(".hb-notes-count")?.textContent).toBe("1 of 1");
    expect(container.querySelector(".hb-notes-live")?.textContent).toBe("Page 1");
    expect((screen.getByRole("button", { name: "Previous page" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(true);
  });

  /** Stands in for the browser's layout: a card 300px wide, where the second section starts on the second page
   *  (320px in) and ends on the third (620px in). `still`: the reader asked for less motion, so a page changes at
   *  once; otherwise it turns, a frame at a time. */
  function layOut(still: boolean) {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0 } as DOMRect);
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      if (this.classList.contains("hb-notes-section")) return [{ left: 320 }, { left: 620 }] as any;
      if (this.classList.contains("hb-notes-heading")) return [{ left: 320 }] as any;
      return [] as any;
    });
    vi.stubGlobal("matchMedia", () => ({ matches: still }));
  }
  const bookOf = (container: HTMLElement) => container.querySelector(".hb-notes-book") as HTMLElement;
  const countOf = (container: HTMLElement) => container.querySelector(".hb-notes-count")?.textContent;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("counts its pages from where the text ends, and goes from one to the next", () => {
    layOut(true);
    const { container } = draw(notes);
    expect(countOf(container)).toBe("1 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    // The book is put on the second page, and the card says where it is (data-at; a host may tick on it).
    expect(bookOf(container).scrollLeft).toBe(300);
    expect(countOf(container)).toBe("2 of 3");
    expect(container.querySelector(".hb-notes")?.getAttribute("data-at")).toBe("1");
    expect(container.querySelector(".hb-notes-live")?.textContent).toBe("Page 2");
    fireEvent.keyDown(bookOf(container), { key: "ArrowRight" });
    expect(countOf(container)).toBe("3 of 3");
    fireEvent.keyDown(bookOf(container), { key: "ArrowRight" });
    expect(countOf(container)).toBe("3 of 3");
    fireEvent.keyDown(bookOf(container), { key: "PageUp" });
    expect(countOf(container)).toBe("2 of 3");
  });

  it("opens on the page a host kept, and tells the host each page the reader turns to", () => {
    layOut(true);
    const onPage = vi.fn();
    const block = readBlocks([notes])[0] as NotesBlock;
    const { container } = render(<Notes {...block} draw={() => []} startPage={2} onPage={onPage} />);
    expect(countOf(container)).toBe("3 of 3");
    expect(bookOf(container).scrollLeft).toBe(600);
    expect(onPage).not.toHaveBeenCalled();  // opening where it was is no turn
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPage.mock.calls).toEqual([[1]]);
  });

  it("holds on to the page it was asked for while it is laid out shorter than it will be", () => {
    layOut(true);
    let resized = () => {};
    vi.stubGlobal("ResizeObserver", class { constructor(done: () => void) { resized = done; } observe() {} disconnect() {} });
    const onPage = vi.fn();
    const block = readBlocks([notes])[0] as NotesBlock;
    const { container } = render(<Notes {...block} draw={() => []} startPage={4} onPage={onPage} />);
    expect(countOf(container)).toBe("3 of 3");
    // The typeface arrives, and the text now runs to a sixth page.
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      return (this.classList.contains("hb-notes-section") ? [{ left: 320 - bookOf(container).scrollLeft }, { left: 1520 - bookOf(container).scrollLeft }] : []) as any;
    });
    act(() => resized());
    expect(countOf(container)).toBe("5 of 6");
    expect(onPage).not.toHaveBeenCalled();
  });

  it("turns to a section's page from the contents", () => {
    layOut(true);
    const { container } = draw(notes);
    fireEvent.click(container.querySelectorAll(".hb-notes-entry")[1]);
    expect(bookOf(container).scrollLeft).toBe(300);
    expect(countOf(container)).toBe("2 of 3");
  });

  it("folds a page over the next one, and lands on it", () => {
    vi.useFakeTimers();
    layOut(false);
    const { container } = draw(notes);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    // Mid-turn: the next page already lies underneath, a copy of the page left lies over it, the count waits.
    const leaf = container.querySelector(".hb-notes-leaves .hb-notes-leaf") as HTMLElement;
    expect(leaf).not.toBeNull();
    expect(leaf.querySelector(".hb-notes-cover")).not.toBeNull();
    expect(bookOf(container).scrollLeft).toBe(300);
    expect(countOf(container)).toBe("1 of 3");
    // Nothing is folded yet: no flap to see.
    const flap = container.querySelector(".hb-notes-flap") as HTMLElement;
    expect(flap.style.visibility).toBe("hidden");
    act(() => { vi.advanceTimersByTime(400); });
    // Part of the way: the copy is cut along the crease, and the folded paper shows.
    expect(leaf.style.clipPath).toMatch(/^polygon\(/);
    expect(flap.style.visibility).toBe("visible");
    act(() => { vi.advanceTimersByTime(600); });
    expect(container.querySelector(".hb-notes-leaf")).toBeNull();
    expect(countOf(container)).toBe("2 of 3");
  });

  it("never copies a playing video onto the turning page, and stops it once the page is turned", () => {
    vi.useFakeTimers();
    layOut(false);
    const { container } = draw({ ...notes, sections: [
      { ...notes.sections[0], children: [{ type: "video", url: "https://x.example/tide.mp4" }] }, notes.sections[1]] });
    fireEvent.click(container.querySelector(".hb-video-cover")!);
    expect(container.querySelectorAll("video").length).toBe(1);
    fireEvent.keyDown(bookOf(container), { key: "ArrowRight" });
    // The copy shows the video's cover; the one player is the book's own.
    expect(container.querySelector(".hb-notes-leaf .hb-video-cover")).not.toBeNull();
    expect(container.querySelectorAll("video").length).toBe(1);
    expect(container.querySelector(".hb-notes-leaves video")).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(container.querySelector("video")).toBeNull();
    // Stop had the keys. The book has them now, not a play button on the page that was left.
    expect(document.activeElement).toBe(bookOf(container));
  });

  it("turns two pages for two quick presses, and leaves no leaf behind", () => {
    vi.useFakeTimers();
    layOut(false);
    const { container } = draw(notes);
    fireEvent.keyDown(bookOf(container), { key: "ArrowRight" });
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.keyDown(bookOf(container), { key: "ArrowRight" });
    // The first turn landed at once for the second to begin: one turn only, from the second page.
    expect(container.querySelectorAll(".hb-notes-turn").length).toBe(1);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(countOf(container)).toBe("3 of 3");
    expect(container.querySelector(".hb-notes-leaf")).toBeNull();
  });

  it("follows one finger sideways, falls back from a nudge, and takes no notice of a second finger", () => {
    vi.useFakeTimers();
    layOut(false);
    const { container } = draw(notes);
    const book = bookOf(container);
    const finger = { pointerType: "touch", pointerId: 5, isPrimary: true };
    fireEvent.pointerDown(book, { ...finger, clientX: 250, clientY: 100 });
    fireEvent.pointerMove(book, { ...finger, clientX: 215, clientY: 102 });
    const flap = container.querySelector(".hb-notes-flap") as HTMLElement;
    expect(flap.style.visibility).toBe("visible");
    // A second finger lands: the first keeps the page.
    fireEvent.pointerDown(book, { pointerType: "touch", pointerId: 6, isPrimary: false, clientX: 100, clientY: 300 });
    expect(container.querySelectorAll(".hb-notes-turn").length).toBe(1);
    expect(countOf(container)).toBe("1 of 3");
    // Let go after a nudge: the page falls back.
    fireEvent.pointerUp(book, { ...finger, clientX: 215, clientY: 102 });
    act(() => { vi.advanceTimersByTime(400); });
    expect(container.querySelector(".hb-notes-leaf")).toBeNull();
    expect(countOf(container)).toBe("1 of 3");
    expect(book.scrollLeft).toBe(0);
    // A longer drag, let go: the page turns over.
    fireEvent.pointerDown(book, { ...finger, clientX: 250, clientY: 100 });
    fireEvent.pointerMove(book, { ...finger, clientX: 90, clientY: 104 });
    fireEvent.pointerUp(book, { ...finger, clientX: 90, clientY: 104 });
    act(() => { vi.advanceTimersByTime(800); });
    expect(countOf(container)).toBe("2 of 3");
    // An up-and-down drag is the chat's: no leaf.
    fireEvent.pointerDown(book, { ...finger, clientX: 250, clientY: 100 });
    fireEvent.pointerMove(book, { ...finger, clientX: 252, clientY: 160 });
    expect(container.querySelector(".hb-notes-leaf")).toBeNull();
  });

  it("stays on its page when it rests on something that moves sideways itself", () => {
    layOut(true);
    const { container } = draw(notes);
    const figure = container.querySelector(".hb-notes-figure") as HTMLElement;
    figure.style.overflowX = "auto";
    vi.spyOn(figure, "scrollWidth", "get").mockReturnValue(900);
    fireEvent.keyDown(figure, { key: "ArrowRight" });
    expect(countOf(container)).toBe("1 of 3");
  });
});

describe("The look of a note", () => {
  const card = (container: HTMLElement) => container.querySelector(".hb-notes") as HTMLElement;
  const openRow = () => fireEvent.click(screen.getByRole("button", { name: "Look" }));

  it("is plain without one, and printed in the one it was given", () => {
    const plain = card(draw(notes).container);
    expect(plain.dataset.look).toBe("plain");
    expect(plain.hasAttribute("data-paper")).toBe(false);
    cleanup();
    const cloth = card(draw({ ...notes, look: "Cloth green" }).container);
    expect(cloth.dataset.look).toBe("cloth-green");
    expect(cloth.dataset.paper).toBe("cloth");
  });

  it("changes with a tap, and every word stays", () => {
    const { container } = draw(notes);
    const words = Array.from(container.querySelectorAll(".hb-notes-section")).map((section) => section.textContent);
    openRow();
    expect(screen.getByRole("button", { name: "Plain" }).getAttribute("aria-pressed")).toBe("true");
    for (const [name, look] of [["Newspaper", "newspaper"], ["Cloth book", "cloth"], ["Blue cloth", "cloth-blue"], ["Magazine", "magazine"]]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(card(container).dataset.look).toBe(look);
      expect(Array.from(container.querySelectorAll(".hb-notes-section")).map((section) => section.textContent)).toEqual(words);
      expect(container.textContent).toContain("Most people copy.");
    }
    // The cloth's colours are there for a cloth only; the title is a heading once in any look.
    expect(screen.queryByRole("button", { name: "Blue cloth" })).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBe(1);
  });

  it("closes its row with Escape or a tap elsewhere", () => {
    const { container } = draw(notes);
    openRow();
    fireEvent.keyDown(screen.getByRole("button", { name: "Magazine" }), { key: "Escape" });
    expect(container.querySelector(".hb-notes-look-row")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Look" }));
    openRow();
    fireEvent.pointerDown(document.body);
    expect(container.querySelector(".hb-notes-look-row")).toBeNull();
  });

  it("puts the opening on a newspaper's front page when it is short, and leaves a long one after it", () => {
    const short = draw({ ...notes, look: "newspaper" }).container;
    expect(short.querySelector(".hb-notes-front .hb-notes-lead")?.textContent).toBe("Most people copy.");
    expect(short.querySelector(".hb-notes-intro")).toBeNull();
    cleanup();
    const long = draw({ ...notes, look: "newspaper", intro: "Most people copy what others do. ".repeat(12) }).container;
    expect(long.querySelector(".hb-notes-lead")).toBeNull();
    expect(long.querySelector(".hb-notes-intro")).not.toBeNull();
  });

  it("keeps the board's saved look, and saves a new pick with the board", async () => {
    vi.useFakeTimers();
    forgetBoards();
    let saved: Record<string, unknown> = {};
    const rest = vi.fn(async (_path: string, init?: { method?: string; body?: unknown }) => {
      if (init?.method === "PUT") saved = (init.body as { state: Record<string, unknown> }).state;
      return { state: saved };
    });
    const board = () => render(
      <BlockActions.Provider value={{ send: async () => "nowhere", fill: () => {}, blockId: "7f3a09bc", rest }}>
        <Blocks blocks={readBlocks([notes])} />
      </BlockActions.Provider>);
    board();
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    openRow();
    fireEvent.click(screen.getByRole("button", { name: "Magazine" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    const [key] = Object.keys(saved);
    // The server knows a look by the end of its key (core/store.py, LOOK_KEY_END).
    expect(key.endsWith(".look")).toBe(true);
    expect(saved[key]).toBe("magazine");
    cleanup();
    forgetBoards();
    const { container } = board();
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(card(container).dataset.look).toBe("magazine");
    vi.useRealTimers();
  });

  it("colours the edges of the pages it should, behind the text: a cloth cover, the head of each chapter's page", () => {
    const edges = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>(".hb-notes-edge"));
    expect(edges(draw(notes).container)).toEqual([]);
    cleanup();
    expect(edges(draw({ ...notes, look: "cloth" }).container).map((edge) => edge.className)).toEqual(["hb-notes-edge hb-notes-edge-cover"]);
    cleanup();
    // A phone's card 300px wide: the first chapter starts on page 3, the second on page 5.
    const style = getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => (
      el.classList.contains("hb-notes-book") ? { width: "300px", height: "450px", getPropertyValue: () => "1" } as any : style(el)));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0 } as DOMRect);
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      const number = Number((this as HTMLElement).dataset.number);
      return (this.classList.contains("hb-notes-heading") ? [{ left: 20 + number * 600 }] : []) as any;
    });
    const heads = edges(draw({ ...notes, look: "magazine" }).container).filter((edge) => edge.classList.contains("hb-notes-edge-head"));
    expect(heads.map((head) => head.style.getPropertyValue("--hb-notes-column"))).toEqual(["2", "4"]);
    vi.restoreAllMocks();
  });

  it("leaves the choice to a host that keeps it itself", () => {
    const onLook = vi.fn();
    const block = readBlocks([notes])[0] as NotesBlock;
    const { container, rerender } = render(<Notes {...block} draw={() => []} keptLook={null} onLook={onLook} />);
    openRow();
    fireEvent.click(screen.getByRole("button", { name: "Newspaper" }));
    expect(onLook).toHaveBeenCalledWith("newspaper");
    expect(card(container).dataset.look).toBe("plain");
    rerender(<Notes {...block} draw={() => []} keptLook="newspaper" onLook={onLook} />);
    expect(card(container).dataset.look).toBe("newspaper");
  });
});
