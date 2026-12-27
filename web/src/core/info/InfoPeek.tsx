// The inline peek: an item's details opened in place, under the item, as part of the board's own flow (direction C,
// for narrow boards, and for a wide board with no room for the panel). A labelled region in reading order with no
// focus trap: a notch pointing up at the item, then the head and the details, laid out compact (InfoContent.tsx).
// Nothing floats, so no host clips it; the page simply grows. It scrolls itself into view when it opens.
// Clicks inside are left to bubble (a link in the details must still reach the board's link opener, host/links.ts),
// so an item that acts on a tap draws its peek outside its own tappable element.
// The notch points at the ⓘ the details belong to (the board's open anchor): after every draw, and again when the page
// scrolls sideways (a strip), the window resizes or the peek changes width, it is moved to the ⓘ's centre. This is the
// one place the notch is placed, whatever the item (a stop whose ⓘ follows its title, a row's, a card's in a strip).
//   ⓘ centred at x 201, the peek's inner left edge at x 71 → notch 130px from the peek's left
// Esc closes it, as it does the panel: it holds an overlay layer (core/overlays.ts) while open, so a photo opened large
// from it closes first, and one keypress closes one peek (the one opened last) when several boards have one open. A
// peek stays open in the chat's history, so only an Esc pressed on a board (or with nothing focused) is for it: Esc in
// the chat's composer or a host menu leaves it be.
import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import type { Block } from "../../registry";
import { isTopLayer, popLayer, pushLayer } from "../overlays";
import { InfoBoardContext } from "./InfoBoard";
import type { InfoAct } from "./InfoBoard";
import { detailsLabel } from "./InfoMark";
import { InfoContent } from "./InfoContent";

/** The notch keeps this far from the peek's corners, clear of the rounding. */
const NOTCH_MARGIN = 14;

export function InfoPeek({ title, meta, info, act, onClose }: {
  title: string; meta?: string; info: Block[]; act?: InfoAct; onClose: () => void;
}) {
  const root = useRef<HTMLElement | null>(null);
  const anchor = useContext(InfoBoardContext)?.open?.anchor;
  const mark = useRef(anchor);
  mark.current = anchor;
  const place = () => {
    const peek = root.current;
    const at = mark.current;
    if (!peek || !at?.isConnected) return;
    const a = at.getBoundingClientRect();
    const p = peek.getBoundingClientRect();
    const x = a.left + a.width / 2 - (p.left + peek.clientLeft);
    const lo = NOTCH_MARGIN;
    const hi = Math.max(p.width - NOTCH_MARGIN, lo);
    peek.style.setProperty("--hb-info-notch-x", `${Math.round(Math.min(Math.max(x, lo), hi))}px`);
  };
  useLayoutEffect(place);  // after every draw: a live update can move the ⓘ
  useEffect(() => {
    window.addEventListener("scroll", place, true);  // a strip scrolls sideways: its ⓘ moves under a still peek
    window.addEventListener("resize", place);
    const watcher = typeof ResizeObserver === "undefined" || !root.current ? null : new ResizeObserver(place);
    watcher?.observe(root.current!);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      watcher?.disconnect();
    };
  }, []);
  // Esc closes it (onClose hands focus back to the ⓘ); the latest onClose is read, never a stale one.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const layer = pushLayer();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !isTopLayer(layer)) return;  // a photo opened over it closes first
      // Not e.defaultPrevented: the Webapp marks every Esc handled, even one pressed on a board's ⓘ.
      const at = document.activeElement;
      if (at && at !== document.body && !at.closest(".hb-blocks")) return;
      e.stopImmediatePropagation();  // one keypress steps down exactly one layer
      close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popLayer(layer);
    };
  }, []);
  useEffect(() => {
    const reduced = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.current?.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, []);
  return (
    <section ref={root} className="hb-info-peek" role="region" aria-label={detailsLabel(title)}>
      <span className="hb-info-peek-notch" aria-hidden="true" />
      <InfoContent title={title} meta={meta} info={info} compact onClose={onClose} act={act} />
    </section>
  );
}
