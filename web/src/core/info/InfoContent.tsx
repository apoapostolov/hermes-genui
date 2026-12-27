// Details as GenUI lays them out, the same in the panel (InfoPanel.tsx) and the peek (InfoPeek.tsx): the heading row
// (the title, with the item's time · place under it, and the ✕), then the body arranged by arrangeInfo (arrange.ts):
// the collage or the captions line, the other blocks in order with the facts list where the table was, and the
// action row.
// `compact` is the peek: photos two side by side, tighter facts, buttons full width.
// The body's blocks are drawn with the board's own drawing (DrawBlocks), each knowing it sits in details (InInfo, so
// none shows a ⓘ of its own) and with the board's placement unsaid, so details read left on a centred board too.
// The body and the action row are drawn as one list and split after, so every block keeps the slot chain it would
// have as one list (core/blockState.ts): two links with the same words can't share one.
// An item whose own tap opens its details (an option card, blocks/tiles) hands over what that tap used to do (`act`):
// it is drawn under the body as the details' main button, and stays in view while the body scrolls. `lead` is what a
// sheet says first (the item's headline, InfoSheet.tsx).
import { useContext, useMemo, type ReactNode, type Ref } from "react";
import type { Block } from "../../registry";
import { BlockActions } from "../../host/actions";
import { Icon } from "../../lib/Icon";
import { InlineText } from "../../lib/InlineText";
import { BoardAlign } from "../boardAlign";
import { RenderCapabilities } from "../renderCapabilities";
import { arrangeInfo } from "./arrange";
import { Collage } from "./Collage";
import { DrawBlocks, HostCapsContext } from "./context";
import { DetailStateBoundary } from "./DetailStateBoundary";
import type { InfoAct } from "./InfoBoard";
import { InfoHead } from "./InfoParts";

export function InfoContent({ title, meta, info, compact, onClose, titleId, titleRef, act, lead }: {
  title: string; meta?: string; info: Block[]; compact: boolean;
  onClose: () => void; titleId?: string; titleRef?: Ref<HTMLDivElement>; act?: InfoAct; lead?: ReactNode;
}) {
  const draw = useContext(DrawBlocks);
  const caps = useContext(HostCapsContext);
  const { collage, captions, facts, factsAt, body, actions } = useMemo(() => arrangeInfo(info, caps), [info, caps]);
  const drawn = draw ? draw([...body, ...actions]) : [];
  // The facts list sits where the model wrote its table, among the body's blocks.
  const split = factsAt ?? body.length;
  const main = actToDraw(act, info);
  return (
    <>
      <InfoHead title={title} meta={meta} onClose={onClose} titleId={titleId} titleRef={titleRef} />
      <div className={compact ? "hb-info-body hb-info-compact" : "hb-info-body"}>
        <BoardAlign>
          <DetailStateBoundary>
            {lead}
            {collage && <Collage photos={collage} compact={compact} />}
            {captions && <p className="hb-info-captions">{captions.join(" · ")}</p>}
            {drawn.slice(0, split)}
            {facts && <Facts facts={facts} />}
            {drawn.slice(split, body.length)}
            {actions.length > 0 && <div className="hb-info-actions">{drawn.slice(body.length)}</div>}
          </DetailStateBoundary>
        </BoardAlign>
      </div>
      {main && <InfoFoot act={main} onDone={onClose} />}
    </>
  );
}

/** A label as it reads: its words in lower case with single spaces, so "Book  Landour" and "book landour" are one. */
function asRead(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The item's action to draw as the main button, or undefined when the details already hold a button for the same
 *  thing: one that sends the very same message, or one that reads the same. The model wrote it twice, and one button
 *  is enough: the details' own.
 *    act {label: "Book it", run: "Book it"}, details ending in {type: "button", label: "Book", run: "Book it"} → undefined
 *    act {label: "Book Landour", run: "Book Landour"}, details with a button labelled "Book Landour" that sends
 *    "Book Landour for the weekend" → undefined
 *    details with no such button → the act;  no act → undefined */
export function actToDraw(act: InfoAct | undefined, info: Block[]): InfoAct | undefined {
  if (!act) return undefined;
  type DetailButton = { label?: string; run?: string };
  const sent = new Set<string>();
  const read = new Set<string>();
  for (const block of info as ({ type: string; items?: DetailButton[] } & DetailButton)[]) {
    let buttons: DetailButton[] = [];
    if (block.type === "button") buttons = [block];
    if (block.type === "actions") buttons = block.items ?? [];
    for (const button of buttons) {
      if (button.run) sent.add(button.run);
      if (button.label) read.add(asRead(button.label));
    }
  }
  const sendsTheSame = act.run !== undefined && sent.has(act.run);
  const readsTheSame = read.has(asRead(act.label));
  if (sendsTheSame || readsTheSame) return undefined;
  return act;
}

/** The main button: a tap sends the item's message (run) or puts it in the composer (ask), and the details close, so
 *  the chat shows what the tap did. Where the host has no chat it is drawn switched off, like every button that sends. */
function InfoFoot({ act, onDone }: { act: InfoAct; onDone: () => void }) {
  const { send, fill } = useContext(BlockActions);
  const { chatActions } = useContext(RenderCapabilities);
  const tap = () => {
    if (act.run) void send(act.run);
    else if (act.ask) fill(act.ask);
    onDone();
  };
  const message = act.run ?? act.ask;
  return (
    <div className="hb-info-foot">
      <button type="button" className="hb-pill hb-pill-solid hb-info-act" disabled={!chatActions}
        title={chatActions ? message : "No chat here."} onClick={chatActions ? tap : undefined}>
        <Icon name={act.run ? "spark" : "chat"} size={15} stroke={2.2} />
        <span className="hb-info-act-label">{act.label}</span>
      </button>
    </div>
  );
}

/** A two-column table as label and value lines. */
function Facts({ facts }: { facts: [string, string][] }) {
  return (
    <dl className="hb-info-facts">
      {facts.map(([label, value], i) => (
        <div key={i} className="hb-info-fact">
          <dt><InlineText text={label} /></dt>
          <dd><InlineText text={value} /></dd>
        </div>
      ))}
    </dl>
  );
}
