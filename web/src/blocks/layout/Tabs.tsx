// Tabs: a bar of tab buttons above one panel. Only the picked tab's blocks are drawn. The pick is the BOARD's
// answer from the click itself (core/blockState.ts): a never-updated board, a living update, a move, or a reopen
// lands on the tab the reader left open — the door holds it from the edit onward, mounted or headless alike.
// It is kept by the tab's NAME (and which of the same-named tabs it is), not its position, so a reorder or a removed
// tab leaves the reader on the tab they were reading. A pick an earlier version saved is a number: it still opens
// that tab, by the order the board is first drawn with, and from then on follows the name.
import { useContext, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { BlockActions } from "../../host/actions";
import { BlockSlot, BoardMemory, BoardMemoryPanel, useStoredValue } from "../../core/blockState";
import { peekStored } from "../checklist/savedState";
import { InlineText } from "../../lib/InlineText";
import { slotList } from "../../core/drawSlot";

/**
 * Which tab an arrow key moves to: Right is the next one, Left the one before, wrapping at the ends; any other key
 * stays put. (0 of 3, "ArrowRight") → 1;  (2 of 3, "ArrowRight") → 0;  (0 of 3, "ArrowLeft") → 2;  (1, "Enter") → 1
 */
export function tabAfterKey(current: number, count: number, key: string): number {
  if (key === "ArrowRight") return (current + 1) % count;
  if (key === "ArrowLeft") return (current - 1 + count) % count;
  return current;
}

/** What a pick is remembered by: the tab's name, and which of the same-named tabs it is.
 *  ["Risks", "Risks"] → ["[\"Risks\",0]", "[\"Risks\",1]"];  ["A", "B", "A"] → A#0, B#0, A#1 */
function tabKeys(labels: string[]): string[] {
  const seen = new Map<string, number>();
  return labels.map((label) => {
    const n = seen.get(label) ?? 0;
    seen.set(label, n + 1);
    return JSON.stringify([label, n]);
  });
}

function isTabKey(saved: unknown): saved is string {
  if (typeof saved !== "string") return false;
  try {
    const parsed: unknown = JSON.parse(saved);
    return Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === "string"
      && Number.isInteger(parsed[1]) && (parsed[1] as number) >= 0;
  } catch { return false; }
}

/** `labels` name the tabs; `badges[i]`, when set, is a count shown beside tab i's label; `panel(i)` draws tab i's
 *  blocks, called only for the picked tab. */
export function Tabs({ labels, badges = [], panel }: {
  labels: string[]; badges?: (number | undefined)[]; panel: (i: number) => ReactNode;
}) {
  const memory = useContext(BoardMemory);
  const panelScope = useContext(BoardMemoryPanel);
  const keys = tabKeys(labels);
  const firstKeys = useRef(keys);   // the order first drawn: a saved number means a place in THAT order, however late it arrives
  const { blockId } = useContext(BlockActions);
  const chain = useContext(BlockSlot);
  const [answer, pick] = useStoredValue<string>({
    door: "identity",
    initial: () => keys[0],
    revive: (saved) => {
      // a saved number (an earlier version) fits the bar → that tab, by the order first drawn, if it is still here;
      // once the page holds a name, a number the door still has must not stomp it. Anything else is ignored.
      if (typeof saved === "number") {
        const held = blockId !== undefined && chain !== null ? peekStored(blockId, chain) : undefined;
        if (typeof held?.value === "string") return null;
        const first = Number.isInteger(saved) && saved >= 0 ? firstKeys.current[saved] : undefined;
        return first !== undefined && keys.includes(first) ? first : null;
      }
      return isTabKey(saved) ? saved : null;
    },
    stored: (value) => value,
  });
  const found = keys.indexOf(answer);
  const picked = found < 0 ? 0 : found;   // a tab that is gone falls back to the first tab, honestly
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId().replace(/[^a-zA-Z0-9]/g, "");
  const onKey = (e: KeyboardEvent) => {
    const next = tabAfterKey(picked, labels.length, e.key);
    if (next === picked) return;
    e.preventDefault();
    pick(keys[next]);
    buttons.current[next]?.focus();
  };
  return (
    <div className="hb-tabs">
      <div className="hb-tab-bar" role="tablist" onKeyDown={onKey}>
        {labels.map((label, i) => (
          <button key={keys[i]} type="button" role="tab" id={`${base}-tab-${i}`} aria-controls={`${base}-panel`}
            aria-selected={i === picked} tabIndex={i === picked ? 0 : -1}
            className={i === picked ? "hb-tab hb-tab-on" : "hb-tab"}
            ref={(el) => { buttons.current[i] = el; }} onClick={() => pick(keys[i])}
            aria-label={badges[i] ? `${label}, ${badges[i]} open` : undefined}>
            <InlineText text={label} />
            {badges[i] ? <span className="hb-tab-badge" aria-hidden="true">{badges[i]}</span> : null}
          </button>
        ))}
      </div>
      <div className="hb-tab-panel hb-appear" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${picked}`} key={picked}>
        {memory === null ? slotList(panel(picked)) : (
          <BoardMemoryPanel.Provider value={`${panelScope}/${picked}`}>
            {slotList(panel(picked))}
          </BoardMemoryPanel.Provider>
        )}
      </div>
    </div>
  );
}
