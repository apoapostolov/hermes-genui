// One board's details: which item's details are open (one at a time on the whole board) and how wide the board is.
// Blocks (core/Blocks.tsx) puts one around every board it draws, so each board, the Expand view's fresh one
// included, starts with nothing open. Items reach it through useInfo (useInfo.tsx); it adds no DOM of its own (the
// board's one panel, BoardInfoPanel in InfoPanel.tsx, sits inside the board root, where Blocks places it).
//   a wide board: tap Kempty's ⓘ → open = {id: "timeline:0#groups.0.items.2", …, mode: "panel"}; no room for the
//   panel beside it → showPeek → mode "peek"; tap the ⓘ again → open = null
//   a narrow board: the same tap → mode "peek"; the board widens past 560px → mode "panel" (placed afresh)
//   on a phone (core/phone.ts): the same tap → mode "sheet", whatever the board's width (InfoSheet.tsx); the phone
//   turned on its side past 640px → mode "peek" or "panel" by the board's width, as above
//   Kempty open, tap Sahastradhara's ⓘ → open = Sahastradhara (Kempty closes)
//   a live update changes Kempty's details (or draws its ⓘ afresh) → open follows them (useInfo calls update)
//   a live update reorders the rows → open stays with Kempty's ⓘ, not with whatever now holds its old place
//   a live update takes Kempty off the board (its ⓘ leaves the page), or its details away → open = null, even when
//   another row moves into Kempty's old place (its id)
//   a tab switched with the arrow keys takes Kempty's ⓘ away (only the tabs redraw) → Kempty's item asks for a
//   recheck as it leaves → open = null
import {
  createContext, useCallback, useContext, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode,
  type RefObject,
} from "react";
import type { Block } from "../../registry";
import { usePhone } from "../phone";
import { RenderCapabilities } from "../renderCapabilities";

/** At this board width and above, details open as a panel beside the ⓘ (InfoPanel.tsx); below it, inline under
 *  the item. */
export const INFO_WIDE_MIN = 560;

/** What an item's own tap did before its details took the tap, drawn as the details' main button: it sends its
 *  message (`run`) or puts it in the composer (`ask`). The label is the words on the button.
 *    {label: "Book the Lonavala cottage", run: "Book the Lonavala cottage"} */
export type InfoAct = { label: string; run?: string; ask?: string };

/** An item's headline, said again at the top of a sheet (a sheet covers the item it belongs to): its figure, the
 *  words under the figure, and its badge.   {value: "₹4,200", label: "per night", badge: "My pick", pick: true} */
export type InfoSum = { value?: string; label?: string; badge?: string; pick?: boolean };

/** How open details show: beside their ⓘ (a wide board), under their item (a narrow one), or as a sheet from the
 *  bottom of the screen (a phone). */
export type InfoMode = "panel" | "peek" | "sheet";

/** The details open on a board: whose (`id`), what they hold, the ⓘ they belong to, and how they show. `opening`
 *  counts the board's openings (each tap that opens details is one more), so the panel is drawn afresh for new
 *  details only, never because their item moved (its id changes when its row is reordered). */
export type OpenInfo = {
  id: string; info: Block[]; title: string; meta?: string; act?: InfoAct; sum?: InfoSum; anchor: HTMLElement;
  mode: InfoMode; opening: number;
};

/** What an item says about its details: the open details without how they show. */
export type ItemInfo = Omit<OpenInfo, "mode" | "opening">;

export type InfoBoardValue = {
  /** The board is at least INFO_WIDE_MIN wide. A board not measured yet (width 0) counts as narrow. */
  wide: boolean;
  open: OpenInfo | null;
  /** Opens these details, closing any others; closes them when they are the ones open. */
  toggle(o: ItemInfo): void;
  close(): void;
  /** Brings the open details up to date with their item (new details, title, time, ⓘ, or id) when they are the
   *  ones open (see isOpenFor; `prev` is the ⓘ the item drew last time); nothing changes when they already match. */
  update(o: ItemInfo, prev: HTMLElement | null | undefined): void;
  /** Shows the open details inline when they are the ones open (a panel that found no room falls back to this). */
  showPeek(id: string): void;
  /** Checks again, after this draw, that the open details' ⓘ is still on the page (closing them when it is not). An
   *  item with details asks for it as it leaves: when only a part of the board redraws (a tab switch), the board's
   *  own check would not run. */
  recheck(): void;
};

/** The board an item sits on, or null for a block drawn outside one (a bare component in a test). */
export const InfoBoardContext = createContext<InfoBoardValue | null>(null);

/** The board's measured width in px, for the panel alone: it places itself again whenever the width changes. (Items
 *  read `wide` from InfoBoardContext, so a resize redraws them only when it crosses 560px.) */
export const BoardWidth = createContext(0);

const NO_BOARD: InfoBoardValue = {
  wide: false, open: null, toggle: () => {}, close: () => {}, update: () => {}, showPeek: () => {}, recheck: () => {},
};

/** The board's details state; outside a board, a board where nothing ever opens. */
export function useInfoBoard(): InfoBoardValue {
  return useContext(InfoBoardContext) ?? NO_BOARD;
}

/** How details open on this board right now: a sheet on a phone (when the host allows one), else the panel on a wide
 *  board and the peek on a narrow one.
 *    modeFor(true, 380) → "sheet";  modeFor(false, 900) → "panel";  modeFor(false, 420) → "peek" */
export function modeFor(sheet: boolean, width: number): InfoMode {
  if (sheet) return "sheet";
  return width >= INFO_WIDE_MIN ? "panel" : "peek";
}

/** Holds one board's open details. `boardRef` is the board's `.hb-blocks` root, measured for its width. */
export function InfoBoard({ boardRef, children }: { boardRef: RefObject<HTMLElement | null>; children: ReactNode }) {
  const width = useBoardWidth(boardRef);
  const wide = width >= INFO_WIDE_MIN;
  const phone = usePhone();
  const { detailSheet } = useContext(RenderCapabilities);
  const sheet = phone && detailSheet !== false;
  const mode = modeFor(sheet, width);
  const [open, setOpen] = useState<OpenInfo | null>(null);
  const openings = useRef(0);
  // A phone opens a sheet. A wide board tries the panel first (the panel falls back to showPeek when it finds no
  // room); a narrow one peeks.
  const toggle = useCallback((o: ItemInfo) => {
    const opening = ++openings.current;
    setOpen((cur) => (cur?.id === o.id ? null : { ...o, mode, opening }));
  }, [mode]);
  const close = useCallback(() => setOpen(null), []);
  const update = useCallback((o: ItemInfo, prev: HTMLElement | null | undefined) => {
    setOpen((cur) => (cur && isOpenFor(cur, o.id, o.anchor, prev) && !sameItem(cur, o)
      ? { ...o, mode: cur.mode, opening: cur.opening } : cur));
  }, []);
  const showPeek = useCallback((id: string) => {
    setOpen((cur) => (cur && cur.id === id && cur.mode !== "peek" ? { ...cur, mode: "peek" } : cur));
  }, []);
  // The board crossed 560px, or the window crossed a phone's width, with details open: open them again the new way
  // (a panel is placed afresh), before the board paints, so no panel is ever left where the old width put it.
  useLayoutEffect(() => {
    setOpen((cur) => (cur && cur.mode !== mode ? { ...cur, mode } : cur));
  }, [mode]);
  // Open details keep the ⓘ they were opened from. When an update takes that ⓘ off the page (its item was replaced
  // or removed), they close rather than show what is no longer on the board. Checked after every draw of the board,
  // and after a recheck: that draws the board again, which skips its unchanged children but runs this check (after
  // the children's own effects, so a redrawn ⓘ has handed itself over first).
  const [, recheck] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    setOpen((cur) => (cur && !cur.anchor.isConnected ? null : cur));
  });
  const value = useMemo(() => ({ wide, open, toggle, close, update, showPeek, recheck }),
    [wide, open, toggle, close, update, showPeek]);
  return (
    <InfoBoardContext.Provider value={value}>
      <BoardWidth.Provider value={width}>{children}</BoardWidth.Provider>
    </InfoBoardContext.Provider>
  );
}

/** Whether the open details are the item's with this id and ⓘ (`anchor`, null when it draws none; `prev`, the ⓘ it
 *  drew the time before, undefined on its first draw). The ⓘ decides while it is still on the page. Once it is gone,
 *  the id counts for an item that drew it last time (its ⓘ drawn afresh) or that is drawn for the first time (its
 *  block drawn afresh, as when a block is added above it), never for an item that drew another ⓘ: an id is an index
 *  path, so after rows are reordered or removed another row may hold the open one's id.
 *    open A's ⓘ as "table:0#rows.0", rows reordered [A, B] → [B, A]: B at rows.0 (another ⓘ, or none) → false;
 *    A at rows.1 (the same ⓘ) → true;  A's ⓘ drawn afresh at rows.0 (the old one gone) → true;
 *    A removed, [A, B] → [B]: B at rows.0 (it drew its own ⓘ last time) → false */
export function isOpenFor(
  open: OpenInfo, id: string, anchor: HTMLElement | null, prev: HTMLElement | null | undefined,
): boolean {
  if (open.anchor === anchor) return true;
  return open.id === id && !open.anchor.isConnected && (prev === undefined || prev === open.anchor);
}

/** Whether open details already show what their item says now. Details compare by content, so an item that
 *  builds its details afresh on every draw does not redraw the board each time. */
function sameItem(a: ItemInfo, b: ItemInfo): boolean {
  return a.id === b.id && a.anchor === b.anchor && a.title === b.title && a.meta === b.meta
    && JSON.stringify(a.act) === JSON.stringify(b.act) && JSON.stringify(a.sum) === JSON.stringify(b.sum)
    && (a.info === b.info || JSON.stringify(a.info) === JSON.stringify(b.info));
}

/** The board's width in whole px, measured before the first paint and again whenever it changes; 0 until then. */
function useBoardWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ref]);
  return width;
}
