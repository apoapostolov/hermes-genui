// The ✦ list and its button: recipes and saved prompts in two panes on a wide window (hover or ↑↓ selects one row,
// its preview on the right), one pane with a row's own screen on a phone. Use prompt fills the blanks, puts the text in
// the message box through the boards' fill and closes the list, never sending. Saved prompts are added, edited and
// deleted through the backend's whole-list save; a missing route says to restart Hermes.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import shipped from "../../../core/prompts/templates.json";
import { BlockActions } from "../host/actions";
import { createPortal } from "react-dom";
import { type PageLayer, PromptButton, type Viewport } from "./PromptButton";
import { HOVER_MS, LOAD_FAILED, NOT_YET, PromptList, type PromptLists } from "./PromptList";

afterEach(cleanup);

const TRIP = shipped[0].text;
const DIWALI = `Make a genui board of my [Diwali] shopping.
- A checklist of gifts by person.
- A progress bar of spend against a [₹40,000] budget.`;

function fakeStore(mine: string[] = [], failSave = false, loadError?: Error, templates: unknown[] = shipped) {
  let saved = [...mine];
  return {
    load: vi.fn(async (): Promise<PromptLists> => {
      if (loadError) throw loadError;
      return { templates, mine: saved };
    }),
    save: vi.fn(async (next: string[]) => {
      if (failSave) throw new Error("prompt 1 is empty");
      saved = next.map((p) => p.trim());
      return saved;
    }),
  };
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

type DrawOpts = { mine?: string[]; narrow?: boolean; onePane?: boolean; failSave?: boolean; loadError?: Error;
  templates?: unknown[] };

async function drawList(opts: DrawOpts = {}) {
  const store = fakeStore(opts.mine, opts.failSave, opts.loadError, opts.templates);
  const fill = vi.fn();
  const send = vi.fn(async () => "sent" as const);
  const onClose = vi.fn();
  const wrap = (node: ReactNode) => <BlockActions.Provider value={{ send, fill }}>{node}</BlockActions.Provider>;
  render(wrap(<PromptList store={store} onClose={onClose} narrow={opts.narrow} onePane={opts.onePane} />));
  await settle();
  return { store, fill, send, onClose };
}

const rows = () => screen.getAllByRole("option");
const lit = () => rows().filter((r) => r.getAttribute("aria-selected") === "true");
// The pointer stops on a row for longer than the list's hover pause, so the row takes the preview.
const rest = (row: HTMLElement) => act(async () => {
  fireEvent.mouseMove(row);
  await new Promise((r) => setTimeout(r, HOVER_MS + 20));
});
const titles = () => rows().map((r) => r.querySelector(".hb-pr-title")!.textContent);
const previewTitle = () => document.querySelector(".hb-pr-pane .hb-pr-phead b")?.textContent;
const fullPrompt = () => document.querySelector(".hb-pr-full")!.textContent;
const myTab = () => screen.getByRole("tab", { name: /My prompts/ });

describe("the prompt list: two panes", () => {
  it("lists the fifteen recipes with their titles and the blocks each one draws", async () => {
    await drawList();
    expect(screen.getByRole("tab", { name: "Recipes" }).getAttribute("aria-selected")).toBe("true");
    expect(titles()).toEqual(["Trip planner", "Stock deep-dive", "Compare & pick", "My week", "Learn a topic",
      "Loan what-if", "Habit tracker", "Research report", "Presentation", "Draw it for me", "Notes like a book",
      "Watch it change", "Learn from a video", "Help me decide", "Numbers check-up"]);
    expect(rows()[8].querySelector(".hb-pr-sub")!.textContent).toBe(
      "Slides to swipe · KPI tiles · Line chart · Numbers that play · Its own drawing · Suggestions");
    expect(rows()[0].querySelector(".hb-pr-sub")!.textContent).toBe(
      "Up next · Calendar · Day tabs + timeline · Table · Bar chart · Calculator · Suggestions");
    expect(rows()[0].querySelector(".hb-pr-glyph-box")!.textContent).toBe("✈");
    expect(previewTitle()).toBe("Trip planner");
    expect(document.querySelector(".hb-pr-pane .hb-pr-phead span")!.textContent).toBe("7 blocks");
  });

  it("lights exactly one row: hover and ↑↓ move it, and the preview follows", async () => {
    await drawList();
    expect(lit()).toEqual([rows()[0]]);
    await rest(rows()[3]);
    expect(lit()).toEqual([rows()[3]]);
    expect(previewTitle()).toBe("My week");
    const list = screen.getByRole("listbox");
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(lit()).toEqual([rows()[4]]);
    fireEvent.keyDown(list, { key: "ArrowUp" });
    fireEvent.keyDown(list, { key: "ArrowUp" });
    expect(lit()).toEqual([rows()[2]]);
    expect(previewTitle()).toBe("Compare & pick");
    fireEvent.click(rows()[5]);
    expect(lit()).toEqual([rows()[5]]);
    expect(list.getAttribute("aria-activedescendant")).toBe(rows()[5].id);
  });

  it("keeps the preview when the pointer only crosses rows on its way to the buttons", async () => {
    await drawList();
    await rest(rows()[5]); // Loan what-if
    await act(async () => {
      fireEvent.mouseMove(rows()[6]); // crossing Habit tracker towards "Save a copy"
      fireEvent.mouseLeave(screen.getByRole("listbox"));
      await new Promise((r) => setTimeout(r, HOVER_MS + 20));
    });
    expect(lit()).toEqual([rows()[5]]);
    expect(previewTitle()).toBe("Loan what-if");
    fireEvent.click(rows()[2]); // a click takes the row at once
    expect(previewTitle()).toBe("Compare & pick");
  });

  it("has no row highlight of its own on hover or focus, so a second row never lights", () => {
    const css = Object.values(import.meta.glob("./prompts.css", { query: "?raw", import: "default", eager: true }))[0] as string;
    expect(css).not.toMatch(/\.hb-pr-row:(hover|focus-within)/);
    expect(css).toMatch(/\.hb-pr-row\[aria-selected="true"\] \{ background/);
    // On a phone (one pane) the row isn't tinted until the keyboard moves through the list.
    expect(css).toMatch(/\.hb-pr-onepane \.hb-pr-list:not\(:focus-visible\) \.hb-pr-row\[aria-selected="true"\] \{ background: none/);
  });

  it("lands keyboard focus on the rows", async () => {
    await drawList();
    expect(document.activeElement).toBe(screen.getByRole("listbox"));
  });

  it("shows the blanks as labelled fields in text order, sketches the board and folds the full prompt", async () => {
    await drawList();
    const fields = within(document.querySelector(".hb-pr-fields")!).getAllByRole("textbox") as HTMLInputElement[];
    expect(fields.map((f) => f.getAttribute("aria-label")))
      .toEqual(["Days", "Place", "From", "Hotels", "Travellers", "Currency"]);
    expect(fields.map((f) => f.value)).toEqual(["3", "Mahabaleshwar", "Pune", "5", "2", "INR"]);
    const shapes = within(screen.getByRole("group", { name: "What the board looks like" })).getAllByRole("img");
    expect(shapes.map((s) => s.getAttribute("aria-label"))).toEqual(
      ["Up next", "Calendar", "Day tabs + timeline", "Table", "Bar chart", "Calculator", "Suggestions"]);
    expect(shapes[0].dataset.name).toBe("Up next"); // shown on hover (prompts.css)
    expect(document.querySelector("details.hb-pr-fold")!.hasAttribute("open")).toBe(false);
    expect(fullPrompt()).toBe(TRIP.replace(/\[|\]/g, ""));
  });

  it("changes the full prompt as a field is edited, and Use puts the filled text in the box without sending", async () => {
    const { fill, send, onClose } = await drawList();
    fireEvent.change(screen.getByRole("textbox", { name: "Place" }), { target: { value: "Goa" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Days" }), { target: { value: "5" } });
    expect(fullPrompt()).toMatch(/^Draw a genui board for a 5-day trip to Goa this weekend, from Pune\.\n/);
    expect([...document.querySelectorAll(".hb-pr-full .hb-pr-blank")].map((b) => b.textContent).slice(0, 2))
      .toEqual(["5", "Goa"]);
    fireEvent.click(screen.getByRole("button", { name: "Use prompt" }));
    expect(fill).toHaveBeenCalledWith(TRIP.replace("[3]", "5").replace("[Mahabaleshwar]", "Goa").replace(/\[|\]/g, ""));
    expect(send).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("an emptied field falls back to its blank's word; values stay per prompt while the list is open", async () => {
    const { fill } = await drawList();
    fireEvent.change(screen.getByRole("textbox", { name: "Place" }), { target: { value: "" } });
    await rest(rows()[1]);
    await rest(rows()[0]);
    expect((screen.getByRole("textbox", { name: "Place" }) as HTMLInputElement).value).toBe("");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
    expect(fill).toHaveBeenCalledWith(TRIP.replace(/\[|\]/g, ""));
  });

  it("uses the prompt on ↵ in a field, and ↑↓ there stay the field's", async () => {
    const { fill } = await drawList();
    const place = screen.getByRole("textbox", { name: "Place" });
    fireEvent.change(place, { target: { value: "Goa" } });
    fireEvent.keyDown(place, { key: "ArrowDown" });
    expect(lit()).toEqual([rows()[0]]);
    fireEvent.keyDown(place, { key: "Enter" });
    expect(fill).toHaveBeenCalledWith(TRIP.replace("[Mahabaleshwar]", "Goa").replace(/\[|\]/g, ""));
  });

  it("uses a row on a double-click", async () => {
    const { fill, onClose } = await drawList();
    fireEvent.doubleClick(rows()[6]);
    expect(fill).toHaveBeenCalledWith(shipped[6].text.replace(/\[|\]/g, ""));
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the action bar under the preview: Save a copy and Use prompt for a recipe, Edit and Delete for yours", async () => {
    await drawList({ mine: [DIWALI] });
    const bar = document.querySelector(".hb-pr-pane > .hb-pr-bar") as HTMLElement;
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Save a copy", "Use prompt↵"]);
    fireEvent.click(myTab());
    const mineBar = document.querySelector(".hb-pr-pane > .hb-pr-bar") as HTMLElement;
    expect(within(mineBar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Edit", "Delete", "Use prompt↵"]);
  });

  it("titles a saved prompt from its first line, sketches the blocks it mentions and makes fields of its blanks", async () => {
    await drawList({ mine: [DIWALI, "Just ask something"] });
    fireEvent.click(myTab());
    expect(titles()).toEqual(["My Diwali shopping", "Just ask something"]);
    expect(rows()[0].querySelector(".hb-pr-sub")!.textContent).toBe("Checklist · Progress");
    expect(rows()[1].querySelector(".hb-pr-sub")!.textContent).toBe("Your prompt");
    expect(document.querySelector(".hb-pr-pane .hb-pr-phead span")!.textContent).toBe("2 blocks · saved by you");
    const fields = within(document.querySelector(".hb-pr-fields")!).getAllByRole("textbox");
    expect(fields.map((f) => f.getAttribute("aria-label"))).toEqual(["Diwali", "₹40,000"]);
    expect(document.querySelector(".hb-pr-flabel")).toBeNull();
    await rest(rows()[1]);
    expect(screen.queryByRole("group", { name: "What the board looks like" })).toBeNull(); // no blocks, no sketch
    expect(document.querySelector(".hb-pr-fields")).toBeNull();
  });

  it("says what My prompts is for while it is empty", async () => {
    await drawList();
    fireEvent.click(myTab());
    expect(screen.getByText(/Nothing saved yet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ New prompt" })).toBeTruthy();
    expect(screen.getByText(/Your saved prompts show here/)).toBeTruthy();
  });

  it("counts saved prompts on the tab, but shows no 0", async () => {
    await drawList();
    expect(myTab().textContent).toBe("My prompts");
    cleanup();
    await drawList({ mine: ["One", "Two"] });
    expect(myTab().textContent).toBe("My prompts2");
  });

  it("pastes a prompt in the right pane, saves it on top and selects it on My prompts", async () => {
    const { store, fill } = await drawList({ mine: ["Older prompt"] });
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    expect(myTab().getAttribute("aria-selected")).toBe("true");
    expect(lit()).toEqual([]); // nothing lit while a new one is pasted
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // nothing typed yet
    const box = screen.getByRole("textbox", { name: "New prompt" });
    expect(box.closest(".hb-pr-pane")).toBeTruthy();
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "   " } });
    expect(save.disabled).toBe(true); // only spaces
    fireEvent.change(box, { target: { value: "  Plan my [week]  " } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(store.save).toHaveBeenCalledWith(["Plan my [week]", "Older prompt"]);
    expect(titles()).toEqual(["Plan my week", "Older prompt"]);
    expect(lit()).toEqual([rows()[0]]);
    fireEvent.click(screen.getByRole("button", { name: "Use prompt" }));
    expect(fill).toHaveBeenCalledWith("Plan my week");
  });

  it("saves with ⌘↵ and goes back with Esc", async () => {
    const { store } = await drawList();
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Draft" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(store.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Kept" } });
    await act(async () => { fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", metaKey: true }); });
    expect(store.save).toHaveBeenCalledWith(["Kept"]);
  });

  it("edits a saved prompt in place", async () => {
    const { store } = await drawList({ mine: ["First", "Second"] });
    fireEvent.click(myTab());
    await rest(rows()[1]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Edit prompt" }) as HTMLTextAreaElement;
    expect(box.value).toBe("Second");
    fireEvent.change(box, { target: { value: "Second, better" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(store.save).toHaveBeenCalledWith(["First", "Second, better"]);
    expect(lit()).toEqual([rows()[1]]);
    expect(previewTitle()).toBe("Second, better");
  });

  it("asks Keep or Delete in the bar before deleting", async () => {
    const { store } = await drawList({ mine: ["First", "Second"] });
    fireEvent.click(myTab());
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Delete this prompt?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(store.save).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Delete" })); });
    expect(store.save).toHaveBeenCalledWith(["Second"]);
    expect(titles()).toEqual(["Second"]);
    expect(screen.queryByText("Delete this prompt?")).toBeNull();
  });

  it("saves a copy of a recipe, with the values typed in, on top of My prompts and selects it", async () => {
    const { store } = await drawList({ mine: ["Older"] });
    fireEvent.change(screen.getByRole("textbox", { name: "Place" }), { target: { value: "Goa" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save a copy" })); });
    const copy = TRIP.replace("[Mahabaleshwar]", "[Goa]");
    expect(store.save).toHaveBeenCalledWith([copy, "Older"]);
    expect(myTab().getAttribute("aria-selected")).toBe("true");
    expect(lit()).toEqual([rows()[0]]);
    expect(previewTitle()).toBe("A 3-day trip to Goa this weekend, from Pune");
    expect((screen.getByRole("textbox", { name: "Goa" }) as HTMLInputElement).value).toBe("Goa");
  });

  it("keeps the box open and says why when the save is refused", async () => {
    await drawList({ failSave: true });
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "x" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(screen.getByRole("alert").textContent).toBe("Couldn't save: prompt 1 is empty");
    expect(screen.getByRole("textbox")).toBeTruthy();
  });

  it("still lists an older backend's one-line templates", async () => {
    await drawList({ templates: [{ text: "Plan a [3]-day trip to [Lisbon] as a timeline", kind: "timeline" }, {}] });
    expect(titles()).toEqual(["Plan a 3-day trip to Lisbon as a timeline"]);
    expect(rows()[0].querySelector(".hb-pr-sub")!.textContent).toBe("Day tabs + timeline");
  });

  it("has no Hide and no footer: only the Settings switch turns the button off", async () => {
    await drawList();
    expect(screen.queryByRole("button", { name: /Hide/ })).toBeNull();
    expect(screen.queryByText(/Settings/)).toBeNull();
    expect(document.querySelector(".hb-pr-foot")).toBeNull();
  });

  it("says to restart Hermes when the routes are not there yet (404), and to try again otherwise", async () => {
    await drawList({ loadError: new Error("404: Not Found") });
    expect(screen.getByText(NOT_YET)).toBeTruthy();
    expect(NOT_YET).toBe("Prompts aren't available yet. Restart Hermes after updating the plugin.");
    cleanup();
    await drawList({ loadError: Object.assign(new Error("Not Found"), { status: 404 }) });
    expect(screen.getByText(NOT_YET)).toBeTruthy();
    cleanup();
    await drawList({ loadError: new Error("500: Internal Server Error") });
    expect(screen.getByText(LOAD_FAILED)).toBeTruthy();
    expect(LOAD_FAILED).toBe("Couldn't load prompts. Close the list and try again.");
  });
});

describe("the prompt list: one pane (a phone, or a small window)", () => {
  const screenOf = () => document.querySelector(".hb-pr-screen") as HTMLElement | null;

  it("goes list → a row's screen → back → Use", async () => {
    const { fill, send, onClose } = await drawList({ narrow: true });
    expect(document.querySelector(".hb-pr-pane")).toBeNull();
    expect(screenOf()).toBeNull();
    fireEvent.click(rows()[1]);
    const detail = screen.getByRole("group", { name: "Stock deep-dive" });
    expect(screen.queryByRole("listbox")).toBeNull(); // the list underneath is hidden while covered
    expect(within(detail).getByRole("textbox", { name: "Stock" })).toBeTruthy();
    expect(within(detail).getByRole("group", { name: "What the board looks like" })).toBeTruthy();
    expect(within(detail).getByText("Full prompt")).toBeTruthy();
    fireEvent.click(within(detail).getByRole("button", { name: "Back" }));
    expect(screenOf()).toBeNull();
    expect(lit()).toEqual([rows()[1]]);
    fireEvent.click(rows()[0]);
    fireEvent.change(screen.getByRole("textbox", { name: "Place" }), { target: { value: "Goa" } });
    fireEvent.click(screen.getByRole("button", { name: "Use prompt" }));
    expect(fill).toHaveBeenCalledWith(TRIP.replace("[Mahabaleshwar]", "Goa").replace(/\[|\]/g, ""));
    expect(send).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("sticks the actions to the bottom of a row's screen", async () => {
    await drawList({ narrow: true, mine: ["Mine"] });
    fireEvent.click(rows()[0]);
    const bar = screenOf()!.lastElementChild as HTMLElement;
    expect(bar.className).toBe("hb-pr-bar");
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Save a copy", "Use prompt"]);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(myTab());
    fireEvent.click(rows()[0]);
    const mineBar = screenOf()!.lastElementChild as HTMLElement;
    expect(within(mineBar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Edit", "Delete", "Use prompt"]);
    fireEvent.click(within(mineBar).getByRole("button", { name: "Delete" }));
    expect(within(screenOf()!).getByRole("button", { name: "Keep" })).toBeTruthy();
  });

  it("closes from the ✕, and puts Cancel and Save above the box, where the keyboard cannot cover them", async () => {
    const { onClose } = await drawList({ narrow: true });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    const save = screen.getByRole("button", { name: "Save" });
    const box = screen.getByRole("textbox");
    expect(save.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" }).closest(".hb-pr-addhead")).toBeTruthy();
    expect(box.closest(".hb-pr-screen")).toBeTruthy();
  });

  it("saves a copy from a row's screen and lands on My prompts with it lit", async () => {
    const { store } = await drawList({ narrow: true });
    fireEvent.click(rows()[6]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save a copy" })); });
    expect(store.save).toHaveBeenCalledWith([shipped[6].text]);
    expect(screenOf()).toBeNull();
    expect(myTab().getAttribute("aria-selected")).toBe("true");
    expect(lit()).toEqual([rows()[0]]);
  });

  it("on a small desktop window opens a row's screen with Enter", async () => {
    await drawList({ onePane: true });
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull(); // the panel closes itself; no ✕
    const list = screen.getByRole("listbox");
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(screen.getByRole("group", { name: "Stock deep-dive" })).toBe(document.activeElement);
  });
});

function viewport(narrow: boolean): Viewport {
  return { get: () => ({ narrow }), listen: () => () => {} };
}

async function drawButton(opts: { narrow?: boolean; spin?: boolean } = {}) {
  const fill = vi.fn();
  render(<div><PromptButton store={fakeStore()} fill={fill} viewport={viewport(Boolean(opts.narrow))}
    spin={() => Boolean(opts.spin)} /><p>outside</p></div>);
  return { fill, spark: screen.getByRole("button", { name: "Prompt ideas" }) };
}

describe("the ✦ button", () => {
  it("opens on an iPhone tap, where Safari sends the touch but never the click, and works the sheet by touch too", async () => {
    const finger = (el: Element) => {
      for (const type of ["pointerdown", "pointerup"]) {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(e, { pointerType: "touch", pointerId: 3, clientX: 5, clientY: 5, button: 0 });
        el.dispatchEvent(e);
      }
    };
    const { spark, fill } = await drawButton({ narrow: true });
    finger(spark.querySelector("path")!);
    await settle();
    expect(screen.getByRole("dialog", { name: "Prompt ideas" })).toBeTruthy();
    finger(screen.getAllByRole("option")[0]);
    await settle();
    finger(screen.getByRole("button", { name: /Use prompt/ }));
    expect(fill).toHaveBeenCalledTimes(1);
  });

  it("opens the list above it and closes on ✦ again, Esc, or a tap outside", async () => {
    const { spark } = await drawButton();
    fireEvent.click(spark);
    await settle();
    expect(screen.getByRole("dialog", { name: "Prompt ideas" }).className).toBe("hb-pr-panel");
    expect(spark.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(spark);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(spark);
    await settle();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(spark);
    fireEvent.click(spark);
    await settle();
    fireEvent.pointerDown(screen.getByText("outside"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on Esc from the rows and from a field", async () => {
    const { spark } = await drawButton();
    fireEvent.click(spark);
    await settle();
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(spark);
    await settle();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Place" }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(spark);
  });

  it("is two panes on a wide window, one pane on a small one", async () => {
    const { spark } = await drawButton();
    fireEvent.click(spark);
    await settle();
    const panel = screen.getByRole("dialog");
    expect(panel.querySelector(".hb-pr-split")).toBeTruthy();
    expect(panel.style.width).toBe("640px");
    const wide = window.innerWidth;
    try {
      Object.defineProperty(window, "innerWidth", { value: 500, configurable: true });
      act(() => { window.dispatchEvent(new Event("resize")); });
      expect(panel.style.width).toBe("484px");
      expect(panel.querySelector(".hb-pr-onepane")).toBeTruthy();
    } finally {
      Object.defineProperty(window, "innerWidth", { value: wide, configurable: true });
    }
  });

  it("still closes on Esc after focus fell back to the page (a deleted row had it)", async () => {
    const { spark } = await drawButton();
    fireEvent.click(spark);
    await settle();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(spark);
  });

  it("leaves Esc alone when focus is somewhere else in the app", async () => {
    const { spark } = await drawButton();
    render(<input aria-label="elsewhere" />);
    fireEvent.click(spark);
    await settle();
    const other = screen.getByRole("textbox", { name: "elsewhere" });
    other.focus();
    fireEvent.keyDown(other, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("puts a pick in the message box through the fill it was given and closes", async () => {
    const { spark, fill } = await drawButton();
    fireEvent.click(spark);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Use prompt" }));
    expect(fill).toHaveBeenCalledWith(TRIP.replace(/\[|\]/g, ""));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens as a bottom sheet over a dimmed page on a phone, in one pane", async () => {
    const { spark } = await drawButton({ narrow: true });
    fireEvent.click(spark);
    await settle();
    expect(screen.getByRole("dialog").className).toBe("hb-pr-panel hb-pr-sheet");
    expect(screen.getByRole("dialog").querySelector(".hb-pr-onepane.hb-pr-narrow")).toBeTruthy();
    fireEvent.click(document.querySelector(".hb-pr-scrim")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("on a phone with the app's page layer, opens the sheet there, outside the message box that clips it", async () => {
    // A real iPhone cut the in-box sheet down to the message box. The app's own dialog draws at page level; this
    // stand-in does the same with a portal, as the app's does.
    const closed = vi.fn();
    const layer: PageLayer = ({ label, onClose, children }) => createPortal(
      <div role="dialog" aria-label={label} className="page-layer">
        <button type="button" onClick={() => { closed(); onClose(); }}>dim</button>{children}
      </div>, document.body);
    const fill = vi.fn();
    const { container } = render(<div className="message-box"><PromptButton store={fakeStore()} fill={fill}
      viewport={viewport(true)} layer={layer} /></div>);
    fireEvent.click(screen.getByRole("button", { name: "Prompt ideas" }));
    await settle();
    const sheet = document.querySelector(".hb-pr-sheet")!;
    expect(sheet.closest(".page-layer")).toBeTruthy();
    expect(container.contains(sheet)).toBe(false);
    expect(document.querySelector(".hb-pr-scrim")).toBeNull(); // the layer brings its own dim
    expect(sheet.classList.contains("hb-pr-paged")).toBe(true);
    fireEvent.click(within(sheet as HTMLElement).getAllByRole("option")[0]);
    await settle();
    fireEvent.click(within(sheet as HTMLElement).getByRole("button", { name: /Use prompt/ }));
    expect(fill).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".hb-pr-sheet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Prompt ideas" }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "dim" }));
    expect(closed).toHaveBeenCalled();
    expect(document.querySelector(".hb-pr-sheet")).toBeNull();
  });

  it("the sheet's ✕ hands focus back to the ✦; Use prompt leaves it to the message box", async () => {
    const layer: PageLayer = ({ children }) => createPortal(<div className="page-layer">{children}</div>, document.body);
    render(<div className="message-box"><PromptButton store={fakeStore()} fill={vi.fn()} viewport={viewport(true)}
      layer={layer} /></div>);
    const spark = screen.getByRole("button", { name: "Prompt ideas" });
    fireEvent.click(spark);
    await settle();
    const sheet = document.querySelector<HTMLElement>(".hb-pr-sheet")!;
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(document.querySelector(".hb-pr-sheet")).toBeNull();
    expect(document.activeElement).toBe(spark);
    fireEvent.click(spark);
    await settle();
    const again = document.querySelector<HTMLElement>(".hb-pr-sheet")!;
    fireEvent.click(within(again).getAllByRole("option")[0]);
    await settle();
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.click(within(again).getByRole("button", { name: /Use prompt/ }));
    expect(document.activeElement).not.toBe(spark);
  });

  it("keeps the wide panel in place even when a page layer is given", async () => {
    const layer: PageLayer = ({ children }) => createPortal(<div className="page-layer">{children}</div>, document.body);
    render(<PromptButton store={fakeStore()} fill={vi.fn()} viewport={viewport(false)} layer={layer} />);
    fireEvent.click(screen.getByRole("button", { name: "Prompt ideas" }));
    await settle();
    expect(document.querySelector(".page-layer")).toBeNull();
    expect(screen.getByRole("dialog").className).toBe("hb-pr-panel");
  });

  it("rests muted like the composer's other icons and wears the accent only while open", async () => {
    const { spark } = await drawButton();
    expect(spark.className).toBe("hb-pr-spark");
    expect(spark.querySelector("svg.hb-pr-glyph")).toBeTruthy(); // a drawn icon, sized like the host's, not a text glyph
    fireEvent.click(spark);
    expect(spark.className).toBe("hb-pr-spark hb-pr-on");
    fireEvent.click(spark);
    expect(spark.className).toBe("hb-pr-spark");
  });

  it("turns once when asked to, and not otherwise", async () => {
    await drawButton({ spin: true });
    expect(document.querySelector(".hb-pr-spin")).toBeTruthy();
    cleanup();
    await drawButton();
    expect(document.querySelector(".hb-pr-spin")).toBeNull();
  });

  it("drops the turn after a second even if the animation never reports its end", async () => {
    vi.useFakeTimers();
    try {
      await drawButton({ spin: true });
      expect(document.querySelector(".hb-pr-spin")).toBeTruthy();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(document.querySelector(".hb-pr-spin")).toBeNull();
      expect(document.querySelector(".hb-pr-glyph")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("turns on every tap or click, starting over each time, on the same icon", async () => {
    const { spark } = await drawButton();
    const icon = spark.querySelector("svg")!;
    fireEvent.click(spark);
    expect(icon.getAttribute("class")).toBe("hb-pr-glyph hb-pr-spin");
    fireEvent.click(spark);
    // The other of two same turns: a new animation name starts it over. The icon itself stays: a new one in the
    // middle of a press loses the press's end, and the chat's long-press menu then opened 0.7s later on an iPhone.
    expect(icon.getAttribute("class")).toBe("hb-pr-glyph hb-pr-spin hb-pr-again");
    expect(spark.querySelector("svg")).toBe(icon);
    fireEvent.click(spark);
    expect(icon.getAttribute("class")).toBe("hb-pr-glyph hb-pr-spin");
  });

  it("keeps a finger's press on the ✦ and in its sheet from the chat's long-press menu, mouse presses pass", async () => {
    // Hermes wraps the chat in a menu that opens on a 0.7s touch hold (and on a right click). The sheet sits in the
    // message box as far as React goes, so a still finger in it opened that menu, unseen, and the next tap closed it.
    const outer = { down: vi.fn(), menu: vi.fn() };
    const layer: PageLayer = ({ children }) => createPortal(<div className="page-layer">{children}</div>, document.body);
    render(<div onPointerDown={(e) => outer.down(e.pointerType)} onContextMenu={outer.menu}>
      <PromptButton store={fakeStore()} fill={vi.fn()} viewport={viewport(true)} layer={layer} /></div>);
    const spark = screen.getByRole("button", { name: "Prompt ideas" });
    fireEvent.pointerDown(spark, { pointerType: "touch" });
    fireEvent.contextMenu(spark);
    fireEvent.click(spark);
    await settle();
    const tab = within(document.querySelector(".hb-pr-paged") as HTMLElement).getByRole("tab", { name: /My prompts/ });
    fireEvent.pointerDown(tab, { pointerType: "touch" });
    fireEvent.pointerDown(tab, { pointerType: "pen" });
    fireEvent.contextMenu(tab);
    expect(outer.down).not.toHaveBeenCalled();
    expect(outer.menu).not.toHaveBeenCalled();
    fireEvent.pointerDown(spark, { pointerType: "mouse" });
    expect(outer.down).toHaveBeenCalledWith("mouse");
  });

  it("turns and takes the accent on hover, only where there is a real pointer", () => {
    const css = Object.values(import.meta.glob("./prompts.css", { query: "?raw", import: "default", eager: true }))[0] as string;
    const hover = /@media \(hover: hover\) and \(pointer: fine\) \{([\s\S]*?)\n\}/.exec(css)![1];
    expect(hover).toMatch(/\.hb-pr-spark:hover \{[^}]*color: var\(--hb-pr-accent\)/);
    expect(hover).toMatch(/\.hb-pr-spark:hover \.hb-pr-glyph \{[^}]*animation: hb-pr-turn/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{[^}]*\.hb-pr-spark:hover \.hb-pr-glyph/);
  });

  it("gives the blanks and the prompt box the theme's field colour, not the fixed near-white one", () => {
    const css = Object.values(import.meta.glob("./prompts.css", { query: "?raw", import: "default", eager: true }))[0] as string;
    // Hermes's --ui-bg-input is #fcfcfc in the dark theme too; --portal-surface-field follows the theme.
    expect(css).not.toMatch(/background: var\(--ui-bg-input/);
    expect(css).toMatch(/--hb-pr-field: var\(--portal-surface-field, /);
    expect(css).not.toMatch(/--hb-pr-field:[^;]*--ui-bg-input/);
    expect(css).toMatch(/\.hb-pr-field \{[^}]*background: var\(--hb-pr-field\)/);
    expect(css).toMatch(/\.hb-pr-box \{[^}]*background: var\(--hb-pr-field\)/);
  });

  it("the turn's keyframes give no start frame that could stick and keep no fill", () => {
    const css = Object.values(import.meta.glob("./prompts.css", { query: "?raw", import: "default", eager: true }))[0] as string;
    const frames = /@keyframes hb-pr-turn \{([\s\S]*?)\n\}/.exec(css)![1];
    expect(frames).not.toMatch(/from|(^|\D)0%\s*\{|scale/);
    // The second name for a tap mid-turn is the very same turn.
    expect(/@keyframes hb-pr-turn-again \{([\s\S]*?)\n\}/.exec(css)![1]).toBe(frames);
    expect(css).toMatch(/\.hb-pr-glyph\.hb-pr-spin \{[^}]*animation:[^;]* 1 none;/);
    const still = /prefers-reduced-motion: reduce\) \{\s*(\.hb-pr-glyph\.hb-pr-spin[^{]*)\{\s*animation: none;\s*\}/.exec(css)!;
    expect(still[1]).toContain(".hb-pr-glyph.hb-pr-spin.hb-pr-again");
  });
});


describe("odd saved prompts and a slow save", () => {
  it("My prompts still opens with a prompt of only brackets, or a blank named like a built-in property", async () => {
    await drawList({ mine: ["[ ]", "Explain [constructor] simply"] });
    fireEvent.click(myTab());
    expect(titles()).toEqual(["Prompt", "Explain constructor simply"]);
    fireEvent.click(rows()[1]);
    expect(fullPrompt()).toBe("Explain constructor simply");
    expect((screen.getByRole("textbox", { name: "constructor" }) as HTMLInputElement).value).toBe("constructor");
  });

  it("while a save is on its way, a saved prompt can't be edited or deleted, so no edit lands on the wrong prompt", async () => {
    const { store } = await drawList({ mine: ["Bee prompt", "Cee prompt"] });
    fireEvent.click(myTab());
    let finish: () => void = () => {};
    store.save.mockImplementationOnce((next: string[]) => new Promise<string[]>((r) => { finish = () => r(next); }));
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ay prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(rows()[0]);
    expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { finish(); });
    await settle();
    expect(titles()).toEqual(["Ay prompt", "Bee prompt", "Cee prompt"]);
    fireEvent.click(rows()[1]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bee prompt, better" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    await settle();
    expect(titles()).toEqual(["Ay prompt", "Bee prompt, better", "Cee prompt"]);
  });

  it("a save that finishes after a new draft was started leaves that draft open", async () => {
    const { store } = await drawList();
    let finish: (v: string[]) => void = () => {};
    store.save.mockImplementationOnce((next: string[]) => new Promise<string[]>((r) => { finish = () => r(next); }));
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "First draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Second draft" } });
    await act(async () => { finish([]); });
    await settle();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Second draft");
    expect(titles()).toContain("First draft");
  });
});
