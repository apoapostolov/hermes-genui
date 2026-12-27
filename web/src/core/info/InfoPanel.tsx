// The anchored panel (direction A, for boards 560px or wider): an item's details float beside its ⓘ, over the
// board, with a notch pointing at the ⓘ. One per board: Blocks places BoardInfoPanel as a child of the board
// root (.hb-blocks, position: relative), and the panel sits there in board coordinates (absolute, never fixed: a
// transformed ancestor would capture a fixed box, see blocks/chart/ChartDetail.tsx). It scrolls with the board.
// Placing it: it is drawn hidden first, measured, and placed by placePanel (place.ts) before the board paints, so it
// never flashes in the wrong place. With no room beside, below or above the ⓘ, the details open inline instead (the
// peek). It is placed again after every draw of the board (a live update may move its ⓘ, a resize may narrow the
// board), when something inside the board scrolls (an Up next row or a table slides its ⓘ along), and when the
// window is resized (a shorter window may leave it hanging below the foot). A scroll of the page or the chat moves
// the board and the panel together, so it is left alone. It draws its item's current details (useInfo keeps the
// board's open details up to date).
//   900px board, Kempty's ⓘ at x 40 → a 340px panel right of the ⓘ;  the same board 200px tall → the inline peek
// A non-modal dialog named by its title: focus moves to the title when it opens and back to the ⓘ when it closes.
// It holds an overlay layer (core/overlays.ts) while it is up, so Esc closes it only when nothing sits over it (a
// photo opened large from it closes first). A press anywhere outside the panel and its ⓘ closes it.
import {
  useContext, useEffect, useId, useLayoutEffect, useReducer, useRef, useState, type CSSProperties,
} from "react";
import { BlockSlot } from "../blockState";
import { isTopLayer, popLayer, pushLayer } from "../overlays";
import { BoardWidth, InfoBoardContext, type OpenInfo } from "./InfoBoard";
import { InfoContent } from "./InfoContent";
import { clamp, panelWidth, placePanel, type Box, type Spot } from "./place";

/** The board's panel: the open details when they are open as a panel on a wide board, else nothing. */
export function BoardInfoPanel() {
  const board = useContext(InfoBoardContext);
  // Read only to redraw on every change of the board's width, which places the panel again (items redraw only when
  // the board crosses 560px).
  useContext(BoardWidth);
  const open = board?.open;
  // Never placed against an ⓘ that has left the page (InfoBoard closes such details after this draw).
  if (!board?.wide || !open || open.mode !== "panel" || !open.anchor.isConnected) return null;
  // Keyed by the opening, not the id: a reordered row's id changes, and its panel must stay (focus, scroll, place).
  return <InfoPanel key={open.opening} open={open} onClose={board.close} onNoRoom={board.showPeek} />;
}

/** The notch stays this far from the panel's corners, clear of the rounding. */
const NOTCH_INSET = 18;

const boxOf = ({ left, top, width, height }: DOMRect): Box => ({ left, top, width, height });

/** The slot of the block the details belong to, so blocks drawn in the panel keep the chain (core/blockState.ts)
 *  they have in the peek, which sits inside the item: "list:0#items.2" → "list:0";  "#items.0" → null */
export function slotOf(id: string): string | null {
  const at = id.lastIndexOf("#");
  return at > 0 ? id.slice(0, at) : null;
}

type Placed = Spot & { notch: number };
const samePlace = (a: Placed, b: Placed) =>
  a.side === b.side && a.left === b.left && a.top === b.top && a.notch === b.notch;

function InfoPanel({ open, onClose, onNoRoom }: {
  open: OpenInfo; onClose: () => void; onNoRoom: (id: string) => void;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const title = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  // Where the panel sits, and where along its edge the notch points at the ⓘ; null while it is being measured.
  const [at, setAt] = useState<Placed | null>(null);
  // The ⓘ as of this draw (a live update can draw it afresh); the listeners below read it without re-subscribing.
  const anchor = useRef(open.anchor);
  anchor.current = open.anchor;

  // After every draw: the board redraws when an update lands or its width changes, and either can move the ⓘ.
  // Setting the same place again is skipped, so this settles after one extra draw at most.
  useLayoutEffect(() => {
    const panel = root.current;
    const board = panel?.parentElement;
    if (!panel || !board || !open.anchor.isConnected) return;
    const a = open.anchor.getBoundingClientRect();
    const b = board.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const view = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const spot = placePanel(boxOf(a), boxOf(b), { width: p.width, height: p.height }, view);
    if (!spot) {
      onNoRoom(open.id);
      return;
    }
    const sideways = spot.side === "right" || spot.side === "left";
    const notch = sideways ? a.top + a.height / 2 - b.top - spot.top : a.left + a.width / 2 - b.left - spot.left;
    const next = { ...spot, notch: clamp(notch, NOTCH_INSET, (sideways ? p.height : p.width) - NOTCH_INSET) };
    setAt((cur) => (cur && samePlace(cur, next) ? cur : next));
  });

  // A scroll inside the board, or a window resize, moves the ⓘ or the window without a draw: draw again, so the
  // effect above places the panel afresh. Scroll events do not bubble, so the window listens in the capture phase.
  //   the Up next row slides the card 40px left → the panel follows;  the chat scrolls → nothing (both move as one);
  //   the panel's own details scroll → nothing (the ⓘ stays put)
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const onScroll = (e: Event) => {
      const panel = root.current;
      const board = panel?.parentElement;
      if (board && e.target instanceof Node && board.contains(e.target) && !panel.contains(e.target)) again();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", again);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", again);
    };
  }, []);

  // Focus moves in once the panel shows (a hidden element takes no focus) …
  const shown = at !== null;
  useLayoutEffect(() => {
    if (shown) title.current?.focus({ preventScroll: true });
  }, [shown]);
  // … and back to the ⓘ when it closes, if it was still inside and the ⓘ is still on the page.
  useLayoutEffect(() => {
    const panel = root.current;
    return () => {
      const mark = anchor.current;
      if (panel?.contains(document.activeElement) && mark.isConnected) mark.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const layer = pushLayer();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !isTopLayer(layer)) return;  // a photo opened over the panel closes first
      e.stopImmediatePropagation();  // one keypress steps down exactly one layer, never two
      onClose();
    };
    const onPress = (e: PointerEvent) => {
      if (!isTopLayer(layer)) return;  // a press in a layer over the panel belongs to that layer
      const target = e.target as Node | null;
      if (target && (root.current?.contains(target) || anchor.current.contains(target))) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress, true);
      popLayer(layer);
    };
  }, [onClose]);

  const style = {
    width: panelWidth(open.info),
    left: at?.left ?? 0,
    top: at?.top ?? 0,
    ...(at ? { "--hb-info-notch": `${at.notch}px` } : { visibility: "hidden" }),
  } as CSSProperties;
  return (
    <div ref={root} className="hb-info-panel" role="dialog" aria-modal="false" aria-labelledby={titleId}
      data-side={at?.side} style={style}>
      <span className="hb-info-panel-notch" aria-hidden="true" />
      <BlockSlot.Provider value={slotOf(open.id)}>
        <InfoContent title={open.title} meta={open.meta} info={open.info} compact={false} onClose={onClose}
          titleId={titleId} titleRef={title} act={open.act} />
      </BlockSlot.Provider>
    </div>
  );
}
