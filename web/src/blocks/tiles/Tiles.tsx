// Cover cards to explore: a photo (or a colour wash), an optional icon, a title and a line. A tap on a card with `ask`
// puts its question in the composer for the user to send; one with `run` sends its message at once.
// A tile with details (`info`) has an ⓘ in its top-right corner. A tile that sends or fills keeps that tap: only the ⓘ
// opens details (a tile with neither opens them on a tap, a pointer convenience; the ⓘ is the keyboard way in). The
// open details are a row of the grid right after the tile's own row (tiles.css), with a notch under the tile, so on a
// phone, where the grid wraps, they open under the tile tapped.
// Option cards: tiles that say what an option is worth weighing by (a figure, facts, a badge, the pick: hasOptionCards
// in read.ts) are drawn as cards to compare, not covers: the figure large, the title, the facts as label and value
// lines. On a phone (core/phone.ts) they sit in one row that swipes sideways, a card at a time, with dots under it.
// An option card with details opens them on a tap anywhere on it, and its run or ask moves into the details as their
// main button: a tap on a card is for looking, never for sending by surprise. Its "Look inside" row is the button a
// keyboard reaches. An option card without details keeps the tile's tap: run sends, ask fills.
import { useContext, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { InfoAct, InfoSum } from "../../core/info/InfoBoard";
import { ItemPeek, StripPeeks } from "../../core/info/ItemPeek";
import { useInfo } from "../../core/info/useInfo";
import { cutAtWord } from "../../core/fields";
import { usePhone } from "../../core/phone";
import { BlockActions } from "../../host/actions";
import { RenderCapabilities, useRemoteImages } from "../../core/renderCapabilities";
import { hasOptionCards, type TileItem } from "./read";
import { Icon } from "../../lib/Icon";

// Chart colours dark enough for white text (amber, cyan and lime are too light), taken in turn.
const WASHES = [1, 4, 8, 3, 6];

export function Tiles({ items }: { items: TileItem[] }) {
  if (hasOptionCards(items)) return <OptionCards items={items} />;
  return (
    <div className="hb-tiles">
      {items.map((tile, i) => <Tile key={i} tile={tile} wash={WASHES[i % WASHES.length]} id={`items.${i}`} />)}
    </div>
  );
}

/**
 * What a tap on a tile does: run sends at once, ask fills the composer, neither does nothing (the card is disabled).
 *   {run: "Add a Gion walk"} → send("Add a Gion walk");  {ask: "Add Arashiyama"} → fill("Add Arashiyama")
 */
function tapOf(tile: TileItem, send: (t: string) => void, fill: (t: string) => void): (() => void) | undefined {
  if (tile.run) return () => send(tile.run!);
  if (tile.ask) return () => fill(tile.ask!);
  return undefined;
}

// `id` is the tile's index path, e.g. "items.2" (useInfo puts the block's slot in front).
function Tile({ tile, wash, id }: { tile: TileItem; wash: number; id: string }) {
  const { send, fill } = useContext(BlockActions);
  const { chatActions } = useContext(RenderCapabilities);
  const remoteImages = useRemoteImages();
  const details = useInfo({ info: tile.info, title: tile.infoTitle ?? tile.title, id });
  const [photoFailed, setPhotoFailed] = useState(false);
  const tap = tapOf(tile, send, fill);
  const colour = `var(--hb-chart-${wash})`;
  const content = (
    <>
      {remoteImages && tile.image && !photoFailed && (
        <img src={tile.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
      )}
      {tile.icon && <span className="hb-tile-icon"><Icon name={tile.icon} size={18} stroke={2.2} /></span>}
      <span className="hb-tile-text">
        <span className="hb-tile-title">{tile.title}</span>
        {tile.subtitle && <span className="hb-tile-subtitle">{tile.subtitle}</span>}
      </span>
    </>
  );
  const style = { background: `linear-gradient(140deg, ${colour}, color-mix(in srgb, ${colour} 55%, #140c24))` };
  const open = details.has && !tap ? details.open : undefined;
  const card = tap
    ? <button type="button" className="hb-tile" disabled={!chatActions} onClick={chatActions ? tap : undefined} title={chatActions ? tile.run : "No chat here."} style={style}>{content}</button>
    : <div className={open ? "hb-tile hb-tile-static hb-tile-open" : "hb-tile hb-tile-static"} style={style} onClick={open}>{content}</div>;
  if (!details.has) return card;
  // The ⓘ is a button of its own, so it sits beside the tile (never inside a tile that is a button), in a cell that
  // takes the tile's place in the grid; the open details follow the cell, as a grid row of their own.
  return (
    <>
      <div className="hb-tile-cell">
        {card}
        {details.mark}
      </div>
      <ItemPeek peek={details.peek} />
    </>
  );
}

// --- Option cards ---

/** The words on a button that does what the card's tap did: the message itself, cut between words when it is long.
 *    "Book the Lonavala cottage" → the same;  a 90-character message → its first words and "…" */
const ACT_LABEL_MAX = 44;

/**
 * What a tap on the card sends or fills, as the button its details (or its own foot row) show. undefined when the
 * card has neither run nor ask.
 *   {run: "Plan the Lonavala trip"} → {label: "Plan the Lonavala trip", run: "Plan the Lonavala trip"}
 *   {ask: "Compare with Matheran"} → {label: "Compare with Matheran", ask: "Compare with Matheran"}
 */
export function actOf(tile: TileItem): InfoAct | undefined {
  if (tile.run) return { label: cutAtWord(tile.run, ACT_LABEL_MAX), run: tile.run };
  if (tile.ask) return { label: cutAtWord(tile.ask, ACT_LABEL_MAX), ask: tile.ask };
  return undefined;
}

/** The card's headline for its sheet (which covers the card): undefined when it has no figure and no badge. */
function sumOf(tile: TileItem): InfoSum | undefined {
  if (tile.value === undefined && tile.badge === undefined) return undefined;
  const sum: InfoSum = {};
  if (tile.value !== undefined) sum.value = tile.value;
  if (tile.valueLabel !== undefined) sum.label = tile.valueLabel;
  if (tile.badge !== undefined) sum.badge = tile.badge;
  if (tile.pick) sum.pick = true;
  return sum;
}

/**
 * Which card a row that swipes sideways rests on, for its dots: the card whose left edge is nearest the row's left
 * edge, and the last card once the row is at its end (the last card never reaches the left edge).
 *   lefts [0, 314, 628], scrolled 300 of at most 540 → 1;  scrolled 540 (the end) → 2;  scrolled 20 → 0
 */
export function cardAt(scrollLeft: number, lefts: number[], maxScroll: number): number {
  if (!lefts.length) return 0;
  if (maxScroll > 0 && scrollLeft >= maxScroll - 2) return lefts.length - 1;
  let best = 0;
  lefts.forEach((left, i) => {
    if (Math.abs(left - scrollLeft) < Math.abs(lefts[best] - scrollLeft)) best = i;
  });
  return best;
}

function OptionCards({ items }: { items: TileItem[] }) {
  const phone = usePhone();
  const row = phone && items.length > 1;
  const strip = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState(0);
  // The dots follow the row as it is swiped. Setting the same card again draws nothing.
  const onScroll = () => {
    const el = strip.current;
    if (!el) return;
    const cards = Array.from(el.querySelectorAll<HTMLElement>(":scope > .hb-opt"));
    if (!cards.length) return;
    const first = cards[0].offsetLeft;
    setAt(cardAt(el.scrollLeft, cards.map((c) => c.offsetLeft - first), el.scrollWidth - el.clientWidth));
  };
  // A live update can leave fewer cards than the row had been swiped past: it then rests on the last one.
  const resting = Math.min(at, items.length - 1);
  const hasDetails = items.some((t) => !!t.info?.length);
  const figure = figureSize(items.map((t) => t.value ?? ""));
  // In a row the cards cannot hold open details between them: details shown inline (a host without sheets) sit once,
  // after the row (StripPeeks); in the grid they follow their own card as a row of the grid.
  return (
    <div className={row ? "hb-opts hb-opts-row" : "hb-opts"} {...(row ? { "data-at": resting } : {})}>
      <StripPeeks has={hasDetails} inline={!row}>
        <div className="hb-opts-strip" ref={strip} onScroll={row ? onScroll : undefined}>
          {items.map((tile, i) => <OptionCard key={i} tile={tile} id={`items.${i}`} figure={figure} />)}
        </div>
        {row && (
          <div className="hb-opts-dots" aria-hidden="true">
            {items.map((_, i) => <span key={i} className={i === resting ? "hb-opts-dot hb-opts-dot-on" : "hb-opts-dot"} />)}
          </div>
        )}
      </StripPeeks>
    </div>
  );
}

/** How large a block's figures are drawn: all at the size its longest one needs, so the cards of one block read on
 *  one line. Up to 7 characters at full size, then two steps smaller, so the longest still fits beside its badge.
 *    ["₹4,200", "₹3,900"] → "";  ["4 h", "2 h 40 m"] → " hb-opt-value-long";
 *    ["₹1,24,000 / yr", "₹90"] → " hb-opt-value-longer" */
function figureSize(values: string[]): string {
  const longest = Math.max(0, ...values.map((value) => value.length));
  if (longest <= 7) return "";
  return longest <= 10 ? " hb-opt-value-long" : " hb-opt-value-longer";
}

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 5 7 7-7 7" />
  </svg>
);

// `id` is the card's index path, e.g. "items.2" (useInfo puts the block's slot in front).
function OptionCard({ tile, id, figure }: { tile: TileItem; id: string; figure: string }) {
  const { send, fill } = useContext(BlockActions);
  const { chatActions } = useContext(RenderCapabilities);
  const remoteImages = useRemoteImages();
  const [photoFailed, setPhotoFailed] = useState(false);
  const act = actOf(tile);
  const details = useInfo({ info: tile.info, title: tile.infoTitle ?? tile.title, id, act, sum: sumOf(tile) });
  const badge = tile.badge !== undefined && (
    <span className={tile.pick ? "hb-chip hb-opt-badge hb-opt-badge-pick" : "hb-chip hb-chip-plain hb-opt-badge"}>{tile.badge}</span>
  );
  // The recommended card with no badge words still says so: a small solid tick in the badge's place.
  const tick = tile.pick && tile.badge === undefined && (
    <span className="hb-opt-tick" role="img" aria-label="Recommended"><Icon name="check" size={13} stroke={3} /></span>
  );
  const mark = badge || tick;
  const hasFigure = tile.value !== undefined;
  const content = (
    <>
      {remoteImages && tile.image && !photoFailed && (
        <span className="hb-opt-photo">
          <img src={tile.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
        </span>
      )}
      {hasFigure && (
        <span className="hb-opt-top">
          <span className="hb-opt-figure">
            <span className={`hb-opt-value${figure}`}>{tile.value}</span>
            {tile.valueLabel && <span className="hb-opt-value-label">{tile.valueLabel}</span>}
          </span>
          {mark}
        </span>
      )}
      <span className="hb-opt-name">
        {tile.icon && <Icon name={tile.icon} size={18} stroke={2} />}
        <span className="hb-opt-title">{tile.title}</span>
        {!hasFigure && mark}
      </span>
      {tile.subtitle && <span className="hb-opt-sub">{tile.subtitle}</span>}
      {tile.facts && (
        <span className="hb-opt-facts">
          {tile.facts.map((fact, i) => (
            <span key={i} className="hb-opt-fact">
              <span className="hb-opt-fact-label">{fact.label}</span>
              <span className="hb-opt-fact-value">{fact.value}</span>
            </span>
          ))}
        </span>
      )}
    </>
  );
  const cls = tile.pick ? "hb-opt hb-opt-pick" : "hb-opt";
  if (details.has) return <LookInside cls={cls} title={tile.title} details={details}>{content}</LookInside>;
  if (!act) return <div className={`${cls} hb-opt-static`}>{content}</div>;
  // No details: the card keeps the tile's tap, and its foot row says what the tap sends or fills.
  const tap = () => {
    if (act.run) void send(act.run);
    else if (act.ask) fill(act.ask);
  };
  return (
    <button type="button" className={`${cls} hb-opt-act`} disabled={!chatActions} onClick={chatActions ? tap : undefined}
      title={chatActions ? act.run ?? act.ask : "No chat here."}>
      {content}
      <span className="hb-opt-more"><span className="hb-opt-more-label">{act.label}</span><Chevron /></span>
    </button>
  );
}

/** An option card with details: a tap anywhere on it opens them (a pointer convenience), and its "Look inside" row is
 *  the real button, the one the details belong to and the keyboard's way in. */
function LookInside({ cls, title, details, children }: {
  cls: string; title: string; details: ReturnType<typeof useInfo>; children: ReactNode;
}) {
  const onRow = (e: MouseEvent) => {
    e.stopPropagation();  // the card's own tap must not also run, or it would open and shut in one tap
    details.open();
  };
  return (
    <>
      <div className={`${cls} hb-opt-open`} onClick={details.open}>
        {children}
        <button ref={details.opener.ref} type="button" className="hb-opt-more" aria-expanded={details.opener.expanded}
          aria-label={`Look inside: ${title}`} onClick={onRow}>
          <span className="hb-opt-more-label">Look inside</span><Chevron />
        </button>
      </div>
      <ItemPeek peek={details.peek} />
    </>
  );
}
