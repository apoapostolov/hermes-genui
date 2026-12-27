// A tiny wireframe of the board a prompt draws: one plain shape per block, top to bottom ("table" → five grey bars,
// "line" → a line). Hover a shape for its name. Every colour comes from the text colour and the accent
// (prompts.css: .hb-pr-sketch), so it reads on a dark theme too.
import type { CSSProperties, ReactNode } from "react";
import { blockName } from "./recipes";

const bars = (n: number, cls?: (i: number) => string | undefined) =>
  Array.from({ length: n }, (_, i) => <i key={i} className={cls?.(i)} />);

const widths = (...w: number[]) => w.map((x, i) => <i key={i} style={{ width: `${x}%` }} />);

const LINE = (
  <svg className="hb-pr-sk-svg" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
    <polyline className="hb-pr-sk-stroke" points="4,36 50,26 100,30 150,12 196,18" />
    <line className="hb-pr-sk-axis" x1="0" y1="44" x2="200" y2="44" />
  </svg>
);

const BAR = (
  <svg className="hb-pr-sk-svg" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
    {[30, 18, 24, 10].map((y, i) => (
      <rect key={i} className={i === 1 ? "hb-pr-sk-hot" : "hb-pr-sk-fill"} x={12 + i * 48} y={y} width="30"
        height={44 - y} rx="3" />
    ))}
  </svg>
);

/** The play triangle on a film or a video. */
const PLAY = <svg className="hb-pr-sk-play" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4 L16 10 L6 16 Z" /></svg>;

const SHAPES: Record<string, () => ReactNode> = {
  upnext: () => <div className="hb-pr-sk-strip">{bars(7)}</div>,
  calendar: () => <div className="hb-pr-sk-cal">{bars(16, (i) => ([2, 5, 9, 12, 14].includes(i) ? "on" : undefined))}</div>,
  tabs: () => (
    <>
      <div className="hb-pr-sk-tabs">{bars(3)}</div>
      <div className="hb-pr-sk-tl">{widths(80, 65, 72)}</div>
    </>
  ),
  table: () => <div className="hb-pr-sk-tbl">{bars(5)}</div>,
  tasks: () => <div className="hb-pr-sk-tbl">{bars(5)}</div>,
  line: () => LINE,
  bar: () => BAR,
  buttons: () => <div className="hb-pr-sk-btns">{bars(3)}</div>,
  kpis: () => <div className="hb-pr-sk-kp">{bars(4)}</div>,
  callout: () => <div className="hb-pr-sk-call" />,
  tiles: () => <div className="hb-pr-sk-tiles">{bars(3)}</div>,
  weather: () => <div className="hb-pr-sk-wx" />,
  checklist: () => <div className="hb-pr-sk-chk">{widths(70, 55, 62)}</div>,
  flow: () => (
    <div className="hb-pr-sk-flow">
      {[0, 1, 2, 3].flatMap((i) => (i ? [<b key={`b${i}`}>›</b>, <i key={i} />] : [<i key={i} />]))}
    </div>
  ),
  flip: () => <div className="hb-pr-sk-flip">{bars(3)}</div>,
  progress: () => <div className="hb-pr-sk-prog"><i /></div>,
  calculator: () => (
    <div className="hb-pr-sk-calc">
      {[30, 55, 70].map((p) => <i key={p} style={{ "--p": `${p}%` } as CSSProperties} />)}
    </div>
  ),
  streak: () => <div className="hb-pr-sk-streak">{bars(7, (i) => (i < 4 ? "on" : undefined))}</div>,
  heatmap: () => (
    <div className="hb-pr-sk-heat">{bars(36, (i) => (i % 5 === 0 ? "hot" : i % 3 === 0 ? "on" : undefined))}</div>
  ),
  sections: () => (
    <>
      <div className="hb-pr-sk-sec">
        <u />
        <svg className="hb-pr-sk-svg hb-pr-sk-short" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
          <polyline className="hb-pr-sk-stroke" points="4,20 60,12 120,15 196,4" />
        </svg>
      </div>
      <div className="hb-pr-sk-sec"><u /></div>
    </>
  ),
  story: () => (
    <>
      <div className="hb-pr-sk-slide"><u />{widths(62, 44)}</div>
      <div className="hb-pr-sk-dots">{bars(5, (i) => (i ? undefined : "on"))}</div>
    </>
  ),
  motion: () => (
    <>
      <div className="hb-pr-sk-race">{widths(92, 74, 58, 36)}</div>
      <div className="hb-pr-sk-time">{PLAY}<i /></div>
    </>
  ),
  drawing: () => (
    <svg className="hb-pr-sk-art" viewBox="0 0 200 56" aria-hidden="true">
      <circle className="hb-pr-sk-hot" cx="156" cy="16" r="9" />
      <path className="hb-pr-sk-fill" d="M14 48 L58 14 L84 34 L104 20 L142 48 Z" />
      <path className="hb-pr-sk-stroke" d="M8 50 q12 -7 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t16 0" />
    </svg>
  ),
  notes: () => (
    <div className="hb-pr-sk-book">
      <div><u />{widths(100, 92, 96)}</div>
      <div>{widths(96, 100, 88, 60)}</div>
    </div>
  ),
  video: () => <div className="hb-pr-sk-video">{PLAY}</div>,
  options: () => (
    <div className="hb-pr-sk-opts">
      {[0, 1, 2].map((i) => <div key={i} className={i === 1 ? "on" : undefined}><u />{widths(80, 60)}</div>)}
    </div>
  ),
  gauge: () => (
    <svg className="hb-pr-sk-art" viewBox="0 0 200 56" aria-hidden="true">
      <path className="hb-pr-sk-arc" d="M58 50 A42 42 0 0 1 142 50" />
      <path className="hb-pr-sk-arc on" d="M58 50 A42 42 0 0 1 121 13.6" />
    </svg>
  ),
  funnel: () => <div className="hb-pr-sk-funnel">{widths(100, 72, 46, 26)}</div>,
  pareto: () => (
    <svg className="hb-pr-sk-svg" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
      {[12, 24, 33, 38].map((y, i) => (
        <rect key={i} className={i ? "hb-pr-sk-fill" : "hb-pr-sk-hot"} x={12 + i * 48} y={y} width="30" height={44 - y}
          rx="3" />
      ))}
      <polyline className="hb-pr-sk-stroke" points="27,12 75,7 123,4 171,2" />
    </svg>
  ),
};

/** The sketch, or nothing when there are no blocks (a saved prompt whose words name none). */
export function Sketch({ blocks }: { blocks: string[] }) {
  if (!blocks.length) return null;
  return (
    <div className="hb-pr-sketch" role="group" aria-label="What the board looks like">
      {blocks.map((kind, i) => (
        <div key={`${i}:${kind}`} className="hb-pr-sb" data-kind={kind} data-name={blockName(kind)} role="img"
          aria-label={blockName(kind)}>
          {SHAPES[kind]?.() ?? <div className="hb-pr-sk-tbl">{bars(2)}</div>}
        </div>
      ))}
    </div>
  );
}
