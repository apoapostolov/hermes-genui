// A table with typed columns, a local filter, ten-row pages, a computed footer and source chips.
// With `interactive: true` it becomes a work surface too: the search row, a tick column and one button whose label
// IS the state ("Select" with nothing ticked, "Send" with a selection) that sends the ticked rows into the chat as
// one message. The selection is the reader's own message, written by ticking rows, so it is submitted whatever
// its length; the command/file guard still holds it back (text about trust, not about who typed it), and a tap the
// host refuses falls back to the composer. The word under
// the tools is only ever the host's own answer, and only the LAST tap may write it. A tick belongs to the
// row's DATA, not to a seat, a page or a hidden filter, so it rides filtering and paging and survives a
// refresh that keeps the data (pick.ts has the whole rule). A table without that word draws exactly what it
// drew before it existed.
import { useContext, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { BoardPersistence } from "../../core/blockState";
import { makeSentRows, readSentRows } from "./sentRows";
import {
  TableSubmissions,
  subscribeNoTableSubmissions,
} from "./submissionLifetime";
import { RenderCapabilities } from "../../core/renderCapabilities";
import { BlockActions, SENT_WORDS, type SendResult } from "../../host/actions";
import { useInfo } from "../../core/info/useInfo";
import { Icon } from "../../lib/Icon";
import { formatNumber } from "../../lib/format";
import { shownCell, wraps } from "./cells";
import { livePicks, pickedMessage, rowKey, rowMatches, selectedRows } from "./pick";
import type { Aggregate, AggregateOp, StructuredRow, StructuredTable as TableBlock } from "./read";

const PAGE = 10;

function aggregateValue(rows: StructuredRow[], a: Aggregate): number | null {
  const values = rows.map((r) => r.cells[a.column]?.value).filter((v): v is number => v !== undefined);
  if (a.op === "count") return values.length;
  if (!values.length) return null;
  if (a.op === "sum") return values.reduce((s, v) => s + v, 0);
  if (a.op === "avg") return values.reduce((s, v) => s + v, 0) / values.length;
  if (a.op === "min") return Math.min(...values);
  return Math.max(...values);
}

function aggregateLabel(op: AggregateOp): string {
  return { sum: "Total", avg: "Average", min: "Lowest", max: "Highest", count: "Count" }[op];
}

/** What the button says: a process ("Select") while nothing is ticked, an action ("Send") once something is.
 *  The accessible name and the hover carry the rest, so the pill stays narrow where a card hugs a narrow table. */
function sendLabel(chosen: number): string {
  return chosen ? "Send" : "Select";
}

export function StructuredTable(table: TableBlock) {
  const {
    caption, columns, rows, filterable, page,
    aggregates, interactive, path,
  } = table;

  const submissions = useContext(TableSubmissions);
  const persistence = useContext(BoardPersistence);

  const submissionPath =
    submissions !== null &&
    interactive &&
    typeof path === "string" &&
    path.length > 0
      ? path
      : null;

  const localRecord = useSyncExternalStore(
    submissions?.subscribe ?? subscribeNoTableSubmissions,
    () => submissionPath !== null && submissions !== null
      ? submissions.getRecord(submissionPath)
      : null,
    () => null,
  );

  const previousRecord =
    submissionPath !== null
      ? readSentRows(
          localRecord ?? persistence?.read(submissionPath),
          table,
        )
      : null;

  const previousIndices = new Set(previousRecord?.rows ?? []);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(page);
  const [picked, setPicked] = useState<string[]>([]); // ticked rows, by their DATA (see pick.rowKey)
  // The last answer AND the message it answers: a word may only describe the selection on screen right now, so a
  // choice that changed while the host was thinking can never be labelled with the old message's result.
  const [answer, setAnswer] = useState<{ text: string; where: SendResult | "pending" } | null>(null);
  // Which tap an answer belongs to: only the LAST tap may write the word, so a slow answer from an earlier one
  // never mislabels the newest choice.
  const taps = useRef(0);
  const { send } = useContext(BlockActions);
  const { chatActions } = useContext(RenderCapabilities);
  // Removal is real removal: a refresh whose SOURCE data dropped (or replaced) a ticked row discards that tick
  // before this render commits, the documented render-phase adjustment for retiring state when the data
  // underneath it changes. Discarding, not hiding, is what keeps a reappearing identical row from coming back
  // ticked and armed to send a choice the reader no longer holds.
  const live = livePicks(rows, columns, picked);
  if (live.length !== picked.length) setPicked(live);
  const searching = filterable || interactive;
  const filtered = useMemo(() => {
    if (!searching) return rows;
    return rows.filter((row) => rowMatches(row, columns, query));
  }, [rows, columns, query, searching]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(at, pages);
  const slice = filtered.slice((current - 1) * PAGE, current * PAGE);
  // React keys follow the ROW'S DATA, not its seat: a refresh that reorders rows keeps each row's DOM node, and any
  // focus inside it, with its own data, so Space still ticks the row the reader had focused. Identical rows are told
  // apart by how many copies came before them, since equal data is one selection but two rows on screen.
  const rowKeys = useMemo(() => {
    const seen = new Map<string, number>();
    const byRow = new Map<StructuredRow, string>();
    for (const row of rows) {
      const base = rowKey(row, columns);
      const copy = seen.get(base) ?? 0;
      seen.set(base, copy + 1);
      byRow.set(row, `${base}#${copy}`);
    }
    return byRow;
  }, [rows, columns]);
  const chosen = selectedRows(rows, columns, picked);
  const message = pickedMessage(caption, columns, rows, picked);
  const span = columns.length + (interactive ? 1 : 0);
  // The first column stays put (sticky) once any row has details, so a row's ⓘ is always in view.
  const anyInfo = rows.some((r) => r.info?.length);

  return (
    <div className={`hb-card hb-table-card hb-table hb-table-structured${interactive ? " hb-table-interactive" : ""}`}>
      {/* Wider than the chat (a phone), the table scrolls sideways in here; a row's open details fit the part in view
          (table.css). */}
      <div className="hb-table-x">
      <table className="hb-table-grid">
        {caption && <caption className="hb-table-caption">{caption}</caption>}
        <thead>
          <tr>
            {interactive && <th className="hb-pick" scope="col" aria-label="Select" />}
            {columns.map((c, ci) => <th key={c.id} scope="col" className={cellClass(c.align, anyInfo && ci === 0)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {slice.map((row, i) => {
            const key = rowKey(row, columns);
            const first = columns[0] ? shownCell(row.cells[columns[0].id], columns[0]) : "";
            return (
              <TableRow
                key={rowKeys.get(row) ?? rowKey(row, columns)}
                row={row}
                rows={rows}
                columns={columns}
                id={`rows.${rows.indexOf(row)}`}
                first={first}
                span={span}
                sticky={anyInfo}
                previouslySent={previousIndices.has(rows.indexOf(row))}
                pick={interactive ? {
                  checked: picked.includes(key),
                  onChange: () => setPicked((p) => (p.includes(key) ? p.filter((x) => x !== key) : [...p, key])),
                  label: `Select row ${first || `#${(current - 1) * PAGE + i + 1}`}`,
                } : null}
              />
            );
          })}
          {!slice.length && (
            <tr>
              <td colSpan={span} className="hb-table-empty-cell">
                {searching && query.trim() ? `Nothing matches “${query.trim()}”.` : "No rows match."}
              </td>
            </tr>
          )}
        </tbody>
        {aggregates.length > 0 && (
          <tfoot>
            <tr>
              {interactive && <td className="hb-pick" />}
              {columns.map((column, ci) => {
                const a = aggregates.find((item) => item.column === column.id);
                if (!a) return <td key={column.id} />;
                const value = aggregateValue(filtered, a);
                return <td key={column.id}>
                  <span className="hb-table-aggregate-label">{ci === 0 ? a.label : aggregateLabel(a.op)}</span>
                  {value !== null ? ` ${formatNumber(value)}` : ` ${shownCell(undefined, column)}`}
                </td>;
              })}
            </tr>
          </tfoot>
        )}
      </table>
      </div>
      {(searching || pages > 1 || interactive) && (
        <div className="hb-table-tools">
          {searching && <input type="search" value={query} placeholder="Filter rows" aria-label="Filter rows"
            onChange={(e) => { setQuery(e.target.value); setAt(1); }} />}
          {interactive && (
            <button
              type="button"
              className="hb-pill hb-table-send"
              title={!chatActions ? "No chat here." : chosen.length ? message : "Tick a row, then send it"}
              aria-label={chosen.length
                ? `Send ${chosen.length} selected ${chosen.length === 1 ? "row" : "rows"} to the chat`
                : "Select a row to send to the chat"}
              disabled={!chatActions || !chosen.length}
              onClick={async () => {
                if (!chatActions || !chosen.length) return;
                // Capture the actual message's rows before dispatch.
                // Later selections and refused taps cannot replace it.
                const submitted =
                  submissionPath !== null
                    ? makeSentRows(table, picked)
                    : null;

                const submissionToken =
                  submissions !== null &&
                  submissionPath !== null &&
                  submitted !== null
                    ? submissions.begin(submissionPath, submitted)
                    : null;

                const tap = ++taps.current;
                setAnswer({ text: message, where: "pending" });

                let where: SendResult = "unknown";
                try {
                  const result = await send(message, { force: true });
                  if (
                    typeof result === "string" &&
                    Object.prototype.hasOwnProperty.call(SENT_WORDS, result)
                  ) where = result;
                } catch {
                  // A lost acknowledgement does not prove non-delivery.
                }

                // Persistence follows confirmed delivery, not the
                // latest-tap rule used by the transient feedback word.
                if (submissions !== null && submissionToken !== null) {
                  submissions.finish(
                    submissionToken,
                    where,
                    persistence !== null
                      ? (key, record) => {
                          persistence.edit(key, record);
                        }
                      : undefined,
                  );
                }

                if (tap === taps.current) setAnswer({ text: message, where });
              }}
            >
              <Icon name="spark" size={14} stroke={2.2} /><span className="hb-pill-label">{sendLabel(chosen.length)}</span>
            </button>
          )}
          {pages > 1 && <div className="hb-table-pages">
            <button type="button" disabled={current === 1} onClick={() => setAt(Math.max(1, current - 1))} aria-label="Previous page">‹</button>
            <span>Page {current} of {pages}</span>
            <button type="button" disabled={current === pages} onClick={() => setAt(Math.min(pages, current + 1))} aria-label="Next page">›</button>
          </div>}
        </div>
      )}
      {interactive && (
        <div className="hb-table-status" role="status" aria-live="polite">
          {!chatActions ? "Sending unavailable in this view." : answer && answer.text === message
            ? answer.where === "pending" ? "Pending…" : SENT_WORDS[answer.where]
            : ""}
        </div>
      )}
    </div>
  );
}

function cellClass(align: string | undefined, sticky: boolean, wrap = false): string | undefined {
  const classes = [
    align ? `hb-align-${align}` : "",
    sticky ? "hb-table-sticky-first" : "",
    wrap ? "hb-wrap" : "",
  ].filter(Boolean);
  return classes.length ? classes.join(" ") : undefined;
}

type RowPick = { checked: boolean; onChange: () => void; label: string };

/** One row. A row with details (`info`) has its ⓘ in the first cell, opens them on a tap (the tick box, a link and
 *  the ⓘ keep their own taps; the ⓘ is the keyboard way in) and shows them in a row under itself. `id` is the row's
 *  index path, e.g. "rows.3", in the whole table (not its page). */
function TableRow({ row, rows, columns, id, first, span, sticky, pick, previouslySent }: {
  row: StructuredRow; rows: StructuredRow[]; columns: TableBlock["columns"]; id: string; first: string; span: number;
  sticky: boolean; pick: RowPick | null; previouslySent: boolean;
}) {
  const { externalResources } = useContext(RenderCapabilities);
  const details = useInfo({ info: row.info, title: row.infoTitle ?? first, id });
  const tap = (e: MouseEvent) => {
    if ((e.target as Element).closest("a, button, input, .hb-pick")) return;
    details.open();
  };
  return (
    <>
      <tr className={details.has ? "hb-table-row-open" : undefined} onClick={details.has ? tap : undefined}>
        {pick && (
          <td className="hb-pick">
            <input type="checkbox" checked={pick.checked} onChange={pick.onChange} aria-label={pick.label} />
          </td>
        )}
        {columns.map((column, ci) => (
          <td key={column.id} className={cellClass(
            column.align, sticky && ci === 0, wraps(row.cells[column.id]?.text ?? "", column.kind),
          )}>
            {column.kind === "sources" ? (
              <span className="hb-table-sources">
                {row.sources.length ? row.sources.map((s, si) => externalResources && s.url ? (
                  <a key={si} href={s.url} target="_blank" rel="noreferrer">{s.label}</a>
                ) : <span key={si}>{s.label}</span>
                ) : <span className="hb-table-empty">{shownCell(undefined, column)}</span>}
              </span>
            ) : column.kind === "bar" ? (
              <span className="hb-table-bar">
                <span className="hb-table-bar-track"><span className="hb-table-bar-fill"
                  style={{ width: `${Math.min(100, Math.max(0, ((row.cells[column.id]?.value ?? 0) / (column.max ?? Math.max(1, ...rows.map((r) => r.cells[column.id]?.value ?? 0)))) * 100))}%` }} /></span>
                <span className="hb-table-bar-value" style={{ minWidth: `${Math.max(...rows.map((r) => shownCell(r.cells[column.id], column).length))}ch` }}>{shownCell(row.cells[column.id], column)}</span>
              </span>
            ) : column.kind === "badge" ? (
              <span className={`hb-chip hb-chip-${row.cells[column.id]?.tone ?? column.tone ?? "plain"}`}>
                {shownCell(row.cells[column.id], column)}
              </span>
            ) : column.kind === "link" && externalResources && row.cells[column.id]?.url ? (
              <a href={row.cells[column.id].url} target="_blank" rel="noreferrer">{shownCell(row.cells[column.id], column)}</a>
            ) : (
              <span>{shownCell(row.cells[column.id], column)}</span>
            )}
            {ci === 0 && previouslySent && (
              <span
                className="hb-chip hb-chip-good hb-table-previously-sent"
                role="img"
                aria-label={`Previously sent row ${first || `#${rows.indexOf(row) + 1}`}`}
                title="Previously sent"
              >
                {" ✓ Sent"}
              </span>
            )}
            {ci === 0 && row.sources.length > 0 && column.kind !== "sources" && (
              <span className="hb-table-source-hint" aria-label={`Sources: ${row.sources.map((s) => s.label).join(", ")}`}>•</span>
            )}
            {ci === 0 && details.mark}
          </td>
        ))}
      </tr>
      {details.peek && <tr className="hb-info-peek-row"><td colSpan={span}>{details.peek}</td></tr>}
    </>
  );
}
