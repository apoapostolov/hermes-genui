// What an item (or a block) with details draws: its ⓘ mark, and the peek it places right after itself while its
// details are open inline (a wide board shows them in its panel instead, InfoPanel.tsx). One call per item, with
// `id` its index path inside its block; the block's identity slot is put in front, so ids stay unique across the
// board and the same after an update.
//   in a timeline at slot "timeline:0": useInfo({info, title: "Kempty Falls", meta: "10:00 · Kempty Falls Road",
//   id: "groups.0.items.2"}) → its details open as "timeline:0#groups.0.items.2"
// Nothing is drawn (has false, no mark, no peek) for an item without details, for one drawn inside details (nothing
// nests) and outside a board.
// An item that opens its details on its own tap may hand over what that tap used to do (`act`: the details draw it
// as their main button) and its headline (`sum`: a sheet says it first). Such an item may also draw an opener of its
// own in place of the ⓘ (an option card's "Look inside"): it gives that button `opener.ref`, and draws no `mark`.
import { useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { Block } from "../../registry";
import { BlockSlot } from "../blockState";
import { DrawBlocks, InInfo } from "./context";
import { InfoBoardContext, isOpenFor, type InfoAct, type InfoSum, type ItemInfo } from "./InfoBoard";
import { InfoMark } from "./InfoMark";
import { InfoPeek } from "./InfoPeek";

export type UseInfo = {
  has: boolean;
  /** The ⓘ, for the item to place where its mark belongs. */
  mark: ReactNode;
  /** The open details, for the item to place right after itself (outside its own tappable element); null when shut
   *  or when they are open as the board's panel. */
  peek: ReactNode;
  /** What tapping the item does when the item has no tap of its own: the same as tapping the ⓘ (opens, or closes). */
  open: () => void;
  /** For an item that draws its own opener in place of the ⓘ: the ref its button takes (the details then belong to
   *  that button, and focus comes back to it), and whether its details are open (its aria-expanded). */
  opener: { ref: RefObject<HTMLButtonElement | null>; expanded: boolean };
};

const NO_OPENER = { ref: { current: null }, expanded: false };
const NOTHING: UseInfo = { has: false, mark: null, peek: null, open: () => {}, opener: NO_OPENER };

export function useInfo({ info, title, meta, id, act, sum }: {
  info?: Block[]; title: string; meta?: string; id: string; act?: InfoAct; sum?: InfoSum;
}): UseInfo {
  const inInfo = useContext(InInfo);
  const draw = useContext(DrawBlocks);
  const slot = useContext(BlockSlot);
  const board = useContext(InfoBoardContext);
  const markRef = useRef<HTMLButtonElement | null>(null);
  const key = `${slot ?? ""}#${id}`;
  /** What the item says about its details right now, for the board; `anchor` is its ⓘ (or its own opener). */
  const say = (anchor: HTMLElement): ItemInfo => {
    const o: ItemInfo = { id: key, info: info ?? [], title, anchor };
    if (meta) o.meta = meta;
    if (act) o.act = act;
    if (sum) o.sum = sum;
    return o;
  };
  // While its details are open, the item keeps them current after every draw: a live update that changes its
  // details, title or time, draws its ⓘ afresh, or renames the item (its ⓘ stays, its id changes) reaches the open
  // panel at once (the board skips what is unchanged). Details that went away close. The ⓘ says which item is open
  // (isOpenFor): rows reordered or removed by an update keep their details, never handing them to what took their
  // place. `prevMark` is the ⓘ as of the last draw (undefined before the first), so an ⓘ drawn afresh is told from
  // another row's.
  const prevMark = useRef<HTMLButtonElement | null | undefined>(undefined);
  useLayoutEffect(() => {
    const anchor = markRef.current;
    const prev = prevMark.current;
    prevMark.current = anchor;
    if (inInfo || !board || !draw || !board.open || !isOpenFor(board.open, key, anchor, prev)) return;
    if (!info?.length || !anchor) board.close();
    else board.update(say(anchor), prev);
  });
  // Leaving the page, the item asks the board to check its open details again: when only a part of the board redraws
  // (a tab switched with the arrow keys), the board's own check would not run, and its panel would stay tied to an ⓘ
  // that is gone. Never a close from here: an item whose ⓘ is drawn afresh leaves before the new one hands itself over.
  const recheck = useRef(board?.recheck);
  recheck.current = board?.recheck;
  useLayoutEffect(() => () => recheck.current?.(), []);
  if (!info?.length || inInfo || !board || !draw) return NOTHING;

  // Decided by the ⓘ as the effect above decides, so a row that moved into the open row's place (its id) never
  // draws a peek, not even for the one draw before the open row's update lands.
  const isOpen = !!board.open && isOpenFor(board.open, key, markRef.current, prevMark.current);
  const open = () => {
    const anchor = markRef.current;
    if (anchor) board.toggle(say(anchor));
  };
  const close = () => {
    board.close();
    markRef.current?.focus({ preventScroll: true });  // the ⓘ sits just above the details: no jump
  };
  return {
    has: true,
    mark: <InfoMark ref={markRef} title={title} expanded={isOpen} onToggle={open} />,
    // Open as a panel, the details float beside the ⓘ instead (the board draws them: InfoPanel.tsx).
    peek: isOpen && board.open?.mode === "peek"
      ? <InfoPeek title={title} meta={meta} info={info} act={act} onClose={close} />
      : null,
    open,
    opener: { ref: markRef, expanded: isOpen },
  };
}
