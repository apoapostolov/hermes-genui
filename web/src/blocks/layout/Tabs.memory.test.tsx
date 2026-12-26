// Tabs keep the reader's place by the tab's name. When a board refreshes, or its tabs are reordered or one is
// removed, the reader stays on the tab they were reading, found by its name and not by its position. The pick is
// saved with the board's other answers, as before, so a board opened again opens on that tab. Same-named tabs are
// told apart by their order, so swapping two of them swaps what the reader sees.
// The door is a small fake over the real route shapes (GET /blocks/{id}, GET/PUT /blocks/{id}/state).
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { forgetBoards } from "../../blocks/checklist/savedState";
import { BlockActions, type Rest } from "../../host/actions";
import { BlockTag } from "../../host/BlockTag";
import { identityOf, kkey } from "../../core/living-identity";
import { readBlocks } from "../../core/readBlocks";

afterEach(() => {
  cleanup();
  forgetBoards();
});

type Door = { boards: Map<string, unknown>; state: Map<string, Record<string, unknown>>; puts: unknown[] };

function restFor(d: Door): Rest {
  return async (path: string, init?: { method?: string; body?: unknown }) => {
    const [head] = path.split("?");
    const parts = head.split("/");
    const id = parts[2];
    if (init?.method === "PUT") {
      d.state.set(id, (init.body as { state: Record<string, unknown> }).state);
      d.puts.push(structuredClone(init.body));
      return { ok: true };
    }
    if (parts[3] === "state") return { state: d.state.get(id) ?? {} };
    if (parts[3] === "versions") return { versions: [] };
    return d.boards.get(id) ?? { error: "not found" };
  };
}

function mountTag(id: string, d: Door, scope = "tabs") {
  const rest = restFor(d);
  return render(
    <BlockActions.Provider value={{ send: async () => "nowhere", fill: () => {}, rest, sessionScope: scope }}>
      <BlockTag id={id} streaming={false} load={async (blockId) => d.boards.get(blockId) ?? { error: "not found" }} />
    </BlockActions.Provider>,
  );
}

const tab = (label: string, view: string) => ({ label, children: [{ type: "text", text: view }] });
const OVERVIEW = tab("Overview", "First view");
const RISKS = tab("Risks", "Second view");
const VERDICT = tab("Verdict", "Third view");
const board = (version: number, ...tabs: unknown[]) => ({
  blocks: [{ type: "tabs", tabs }], version, updated_at: "2026-12-26T09:00:00+00:00",
});
const selected = () => screen.getAllByRole("tab").filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.textContent);

/** A newer version lands: a later tag of the same address pokes the owner, which refetches in place. */
async function refreshTo(d: Door, id: string, next: unknown, version: number) {
  d.boards.set(id, next);
  act(() => { mountTag(id, d); });
  await waitFor(() => expect(document.body.textContent).toContain(`v${version}`));
}

async function readingRisks(id: string, d: Door) {
  d.boards.set(id, board(1, OVERVIEW, RISKS, VERDICT));
  const view = mountTag(id, d);
  await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
  fireEvent.click(screen.getByRole("tab", { name: "Risks" }));
  expect(selected()).toEqual(["Risks"]);
  return view;
}

describe("the reader stays on the tab they were reading", () => {
  it("when the board refreshes with the same tabs", async () => {
    const id = "ab000001";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    await readingRisks(id, d);
    await refreshTo(d, id, board(2, OVERVIEW, tab("Risks", "Second view, updated"), VERDICT), 2);
    expect(selected()).toEqual(["Risks"]);
    expect(screen.getByRole("tabpanel").textContent).toContain("Second view, updated");
  });

  it("when its tabs are reordered", async () => {
    const id = "ab000002";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    await readingRisks(id, d);
    await refreshTo(d, id, board(2, VERDICT, RISKS, OVERVIEW), 2);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Verdict", "Risks", "Overview"]);
    expect(selected()).toEqual(["Risks"]);
    await refreshTo(d, id, board(3, RISKS, OVERVIEW, VERDICT), 3);
    expect(selected()).toEqual(["Risks"]);
    expect(screen.getByRole("tabpanel").textContent).toContain("Second view");
  });

  it("when a tab before it is removed", async () => {
    const id = "ab000003";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    await readingRisks(id, d);
    await refreshTo(d, id, board(2, RISKS, VERDICT), 2);
    expect(selected()).toEqual(["Risks"]);
    expect(screen.getByRole("tabpanel").textContent).toContain("Second view");
  });

  it("and falls back to the first tab, honestly, when the tab it was on is gone", async () => {
    const id = "ab000004";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    await readingRisks(id, d);
    await refreshTo(d, id, board(2, OVERVIEW, VERDICT), 2);
    expect(selected()).toEqual(["Overview"]);
  });

  it("with two tabs of the same name, it is the one they were reading", async () => {
    const id = "ab000005";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    d.boards.set(id, board(1, tab("Notes", "first notes"), tab("Notes", "second notes"), VERDICT));
    mountTag(id, d);
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
    fireEvent.click(screen.getAllByRole("tab")[1]);
    expect(screen.getByRole("tabpanel").textContent).toContain("second notes");
    await refreshTo(d, id, board(2, tab("Notes", "first notes"), tab("Notes", "second notes, updated"), VERDICT), 2);
    expect(screen.getByRole("tabpanel").textContent).toContain("second notes, updated");
  });
});


const tabsKey = (b: ReturnType<typeof board>) => kkey(`${identityOf(readBlocks(b.blocks)[0])}:0`);

describe("the saved state", () => {
  /** Tick, optionally pick Risks, refresh with the tabs reordered; what the board's saved state holds afterwards. */
  async function afterRefresh(id: string, pickRisks: boolean) {
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    const first = { blocks: [
      { type: "checklist", items: ["Passport", "Tickets"] },
      { type: "tabs", tabs: [OVERVIEW, RISKS, VERDICT] },
    ], version: 1, updated_at: "2026-12-26T09:00:00+00:00" };
    d.boards.set(id, first);
    mountTag(id, d);
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
    fireEvent.click(screen.getByRole("checkbox", { name: /Tickets/ }));
    if (pickRisks) fireEvent.click(screen.getByRole("tab", { name: "Risks" }));
    const next = { blocks: [first.blocks[0], { type: "tabs", tabs: [VERDICT, RISKS, OVERVIEW] }],
      version: 2, updated_at: "2026-12-26T09:05:00+00:00" };
    await refreshTo(d, id, next, 2);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const shown = selected();
    cleanup();
    return { saved: (d.state.get(id) ?? {}) as Record<string, unknown>, shown };
  }

  it("holds the tab's name once after a pick and a refresh, and changes no other saved answer", async () => {
    const withPick = await afterRefresh("ab000006", true);
    const without = await afterRefresh("ab000016", false);
    const pickEntries = Object.entries(withPick.saved).filter(([, v]) => typeof v === "string");
    expect(withPick.shown).toEqual(["Risks"]);
    expect(pickEntries.map(([, v]) => v)).toEqual(['["Risks",0]']);
    const others = Object.fromEntries(Object.entries(withPick.saved).filter(([, v]) => typeof v !== "string"));
    expect(others).toEqual(without.saved);   // the tick is exactly as it is when no tab was picked
    expect(Object.values(withPick.saved).some((v) => typeof v === "number")).toBe(false);
  });
});

describe("a board opened again", () => {
  it("opens on the tab the reader left, in the same page, as before", async () => {
    const id = "ab000007";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    const view = await readingRisks(id, d);
    view.unmount();
    cleanup();
    mountTag(id, d);
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
    expect(selected()).toEqual(["Risks"]);
  });

  it("opens on the saved tab, by name, in a fresh page, wherever that tab stands", async () => {
    const id = "ab000008";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    const b = board(1, VERDICT, OVERVIEW, RISKS);
    d.boards.set(id, b);
    d.state.set(id, { [tabsKey(b)]: '["Risks",0]' });
    mountTag(id, d);
    await waitFor(() => expect(selected()).toEqual(["Risks"]));
  });

  it("opens on the first tab when the saved name is gone", async () => {
    const id = "ab000009";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    const b = board(1, OVERVIEW, VERDICT);
    d.boards.set(id, b);
    d.state.set(id, { [tabsKey(b)]: '["Risks",0]' });
    mountTag(id, d);
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(selected()).toEqual(["Overview"]);
  });
});

describe("a number an earlier version saved", () => {
  it("still opens that tab, by the order the board is first drawn with, and from then on follows the name", async () => {
    const id = "ab000010";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    const b = board(1, OVERVIEW, RISKS, VERDICT);
    d.boards.set(id, b);
    d.state.set(id, { [tabsKey(b)]: 1 });
    mountTag(id, d);
    await waitFor(() => expect(selected()).toEqual(["Risks"]));
    await refreshTo(d, id, board(2, OVERVIEW, VERDICT, RISKS), 2);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(selected()).toEqual(["Risks"]);
    expect(d.puts).toEqual([]);   // reading an old number saves nothing by itself
  });

  it.each([[7, 0], [-1, 1], [1.5, 2], ["x", 3], [true, 4], [{ a: 1 }, 5], [["Risks", 0], 6], ['["Risks"]', 7], ['[1,0]', 8]])(
    "ignores %j: it fits no tab", async (junk, n) => {
      const id = `ab00010${n}`;
      const d: Door = { boards: new Map(), state: new Map(), puts: [] };
      const b = board(1, OVERVIEW, RISKS, VERDICT);
      d.boards.set(id, b);
      d.state.set(id, { [tabsKey(b)]: junk });
      mountTag(id, d);
      await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(selected()).toEqual(["Overview"]);
    });
});

describe("a saved number that arrives after the board was refreshed", () => {
  it("still opens the tab at that place in the order the board was first drawn with", async () => {
    const id = "ab000020";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    const b = board(1, OVERVIEW, RISKS, VERDICT);
    d.boards.set(id, b);
    d.state.set(id, { [tabsKey(b)]: 1 });   // an earlier version saved "the second tab"
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const base = restFor(d);
    const rest: Rest = async (path, init) => {
      if (init?.method !== "PUT" && path.split("?")[0].split("/")[3] === "state") await gate;   // the answer is held back
      return base(path, init);
    };
    render(
      <BlockActions.Provider value={{ send: async () => "nowhere", fill: () => {}, rest, sessionScope: "tabs" }}>
        <BlockTag id={id} streaming={false} load={async (blockId) => d.boards.get(blockId) ?? { error: "not found" }} />
      </BlockActions.Provider>,
    );
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
    d.boards.set(id, board(2, OVERVIEW, VERDICT, RISKS));   // a refresh reorders before the answer lands
    act(() => { mountTag(id, d); });
    await waitFor(() => expect(document.body.textContent).toContain("v2"));
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Overview", "Verdict", "Risks"]);
    release();
    await waitFor(() => expect(selected()).toEqual(["Risks"]));
  });
});

describe("keyboard focus follows the same tab", () => {
  it("stays on Risks when the tabs are reordered, and ArrowRight goes to its neighbour", async () => {
    const id = "ab000021";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    await readingRisks(id, d);
    const risks = screen.getByRole("tab", { name: "Risks" });
    risks.focus();
    expect(document.activeElement).toBe(risks);
    await refreshTo(d, id, board(2, VERDICT, OVERVIEW, RISKS), 2);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Verdict", "Overview", "Risks"]);
    expect(document.activeElement?.textContent).toBe("Risks");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });   // Risks is last: its neighbour wraps to Verdict
    expect(selected()).toEqual(["Verdict"]);
    expect(document.activeElement?.textContent).toBe("Verdict");
  });

  it("keeps each tab's id matching the panel's aria-labelledby and the tab's aria-controls", async () => {
    const id = "ab000022";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    await readingRisks(id, d);
    await refreshTo(d, id, board(2, VERDICT, RISKS, OVERVIEW), 2);
    const on = screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")!;
    const panel = screen.getByRole("tabpanel");
    expect(panel.getAttribute("aria-labelledby")).toBe(on.id);
    expect(on.getAttribute("aria-controls")).toBe(panel.id);
    expect(new Set(screen.getAllByRole("tab").map((t) => t.id)).size).toBe(3);
  });
});

describe("answers inside a tab", () => {
  const inside = (version: number, ...tabs: unknown[]) => board(version, ...tabs);
  const NOTES = { label: "Notes", children: [
    { type: "checklist", items: ["Passport", "Tickets"] },
    { type: "form", id: "trip", title: "Weekend", fields: [{ id: "note", kind: "text", label: "Note" }] },
  ] };

  it("ticks and a form draft survive a refresh and a reopen", async () => {
    const id = "ab000020";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    d.boards.set(id, inside(1, OVERVIEW, NOTES));
    const view = mountTag(id, d);
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Tickets/ }));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "window seat" } });
    await new Promise((resolve) => setTimeout(resolve, 600));
    await refreshTo(d, id, inside(2, NOTES, OVERVIEW), 2);
    expect(selected()).toEqual(["Notes"]);
    expect(screen.getByRole("checkbox", { name: /Tickets/ }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe("window seat");
    view.unmount();
    cleanup();
    mountTag(id, d);
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
    expect(selected()).toEqual(["Notes"]);
    expect(screen.getByRole("checkbox", { name: /Tickets/ }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe("window seat");
  });

  it("a sent form stays sent after a refresh and a reopen", async () => {
    const id = "ab000021";
    const d: Door = { boards: new Map(), state: new Map(), puts: [] };
    d.boards.set(id, inside(1, OVERVIEW, NOTES));
    const rest = restFor(d);
    const draw = () => render(
      <BlockActions.Provider value={{ send: async () => "sent", fill: () => {}, rest, sessionScope: "tabs" }}>
        <BlockTag id={id} streaming={false} load={async (blockId) => d.boards.get(blockId) ?? { error: "not found" }} />
      </BlockActions.Provider>,
    );
    const view = draw();
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "window seat" } });
    fireEvent.submit(screen.getByLabelText("Note").closest("form")!);
    await waitFor(() => expect(screen.getByText(/✓ Sent/)).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 600));
    await refreshTo(d, id, inside(2, NOTES, OVERVIEW), 2);
    expect(selected()).toEqual(["Notes"]);
    expect(screen.getByText(/✓ Sent/)).toBeTruthy();
    view.unmount();
    cleanup();
    draw();
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
    expect(selected()).toEqual(["Notes"]);
    expect(screen.getByText(/✓ Sent/)).toBeTruthy();
  });
});
