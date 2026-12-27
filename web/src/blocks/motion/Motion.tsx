// A motion block: items measured at several points in time, played like a film. Five drawings share one player (a
// play button, a slider for the time, the time written large): lines that draw themselves, bars that race and change
// places, bubbles that move over two axes, a donut whose slices change, and stacked bars that build up. Between two
// frames everything glides; the decisions are in play.ts.
// Inside a story it starts when its slide arrives; on its own it plays once when it first comes into view.
import { useContext, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { formatCompact, formatWithUnit } from "../../lib/format";
import { lessMotion } from "../../lib/motion";
import { ChartTip, type Tip } from "../chart/ChartTip";
import { niceTicks, textWidth } from "../chart/geometry";
import { useWidth } from "../chart/useWidth";
import { SlideOn, SlideRoom } from "../story/onSlide";
import {
  along, barOpened, barsStanding, between, bubbleAt, decimalsFor, frameAtX, frameMs, frameNear, framesAt, gently, headAt,
  labelsToWrite, lineSoFar,
  placesOf, radiusOf, readingAt, rounded, scaleOf, sharesOf, slicePath, stackOf, totalOf, unitIsAWord, valuesBetween,
  type Bubble, type Point, type TappedBar,
} from "./play";
import type { BubblesBlock, LinesBlock, MotionAxis, MotionBlock, NumbersBlock, RaceBlock } from "./read";

/** How long after its slide arrives (or it comes into view) a film starts, in ms: time to see the first frame. */
const START_AFTER_MS = 500;
/** The most bars a race shows at once; an item further down waits below the edge until it climbs. */
const RACE_ROWS = 8;
const ROW_PX = 30;
/** The tallest a row grows on a story's slide. */
const ROW_PX_MOST = 60;
/** The height of the line above a race's bars that names their unit, when it is a word. */
const UNIT_LINE_PX = 20;

/** An item's colour: the charts' eight, in the items' own order (an item keeps its colour for the whole film). */
function colourOf(item: number): string {
  return `var(--hb-chart-${(item % 8) + 1})`;
}

/**
 * The film's clock. `moment` runs from 0 (the first frame) to count - 1 (the last) while it plays, and stops there.
 * play() from the end starts over; seek() stops the film where the reader put it. With less motion asked for, the
 * clock steps from frame to frame instead of gliding.
 */
function useFilm(count: number) {
  const last = count - 1;
  const [moment, setMoment] = useState(0);
  const [playing, setPlaying] = useState(false);
  const clock = useRef(0);

  useEffect(() => {
    if (!playing) return;
    const each = frameMs(count);
    const steps = lessMotion();
    let before = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      clock.current = Math.min(last, clock.current + (now - before) / each);
      before = now;
      let shown = clock.current;
      if (steps) shown = Math.floor(clock.current);
      setMoment(shown);
      if (clock.current >= last) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, count, last]);

  function seek(to: number) {
    const at = Math.max(0, Math.min(last, to));
    clock.current = at;
    setMoment(at);
    setPlaying(false);
  }
  function play() {
    if (clock.current >= last) {
      clock.current = 0;
      setMoment(0);
    }
    setPlaying(true);
  }
  function fromTheStart() {
    clock.current = 0;
    setMoment(0);
    setPlaying(true);
  }
  // A live update can leave fewer frames than the film had reached.
  const shown = Math.min(moment, last);
  return { moment: shown, playing, play, pause: () => setPlaying(false), seek, fromTheStart };
}

export function Motion(block: MotionBlock) {
  const box = useRef<HTMLElement | null>(null);
  const count = block.frames.length;
  const film = useFilm(count);
  const onSlide = useContext(SlideOn);
  const { fromTheStart, pause } = film;
  // Whether the reader has put a hand to the film (played, stopped or moved it) since it last came into view. A film
  // that was touched is the reader's: it does not start over by itself and undo what they did.
  const touched = useRef(false);
  const startUntouched = () => {
    if (!touched.current) fromTheStart();
  };
  const seekByHand = (to: number) => {
    touched.current = true;
    film.seek(to);
  };
  const playByHand = () => {
    touched.current = true;
    if (film.playing) film.pause();
    else film.play();
  };

  // In a story: the film starts a moment after its slide arrives, and stops when the slide leaves.
  useEffect(() => {
    if (onSlide === null || lessMotion()) return;
    if (!onSlide) {
      const stop = window.setTimeout(pause, 0);
      return () => window.clearTimeout(stop);
    }
    // Each arrival is a fresh start: only a touch after it keeps the film from starting.
    touched.current = false;
    const start = window.setTimeout(startUntouched, START_AFTER_MS);
    return () => window.clearTimeout(start);
    // fromTheStart and pause are new functions every render; the slide turning on or off is the only thing to follow
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSlide]);

  // On its own: it plays once, when most of it has first come into view.
  useEffect(() => {
    const el = box.current;
    if (onSlide !== null || !el || lessMotion() || typeof IntersectionObserver === "undefined") return;
    let start = 0;
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watcher.disconnect();
      start = window.setTimeout(startUntouched, START_AFTER_MS);
    }, { threshold: 0.6 });
    watcher.observe(el);
    return () => {
      watcher.disconnect();
      window.clearTimeout(start);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSlide]);

  const now = block.frames[frameNear(film.moment, count)].label;
  const last = count - 1;

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    const at = frameNear(film.moment, count);
    if (event.key === "ArrowRight" || event.key === "ArrowUp") seekByHand(at + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") seekByHand(at - 1);
    else if (event.key === "Home") seekByHand(0);
    else if (event.key === "End") seekByHand(last);
    else return;
    event.preventDefault();
    // The slider's keys stay with the film: a story around it does not change slide.
    event.stopPropagation();
  }

  let playLabel = "Play";
  if (film.playing) playLabel = "Pause";
  else if (film.moment >= last) playLabel = "Play again";
  return (
    <figure className="hb-card hb-motion" ref={box} data-kind={block.kind}>
      {block.title && <div className="hb-card-title">{block.title}</div>}
      {block.kind === "lines" && <Lines block={block} moment={film.moment} now={now} onSeek={seekByHand} />}
      {block.kind === "race" && <Race block={block} moment={film.moment} now={now} />}
      {block.kind === "bubbles" && <Bubbles block={block} moment={film.moment} now={now} playing={film.playing} />}
      {block.kind === "donut" && <Donut block={block} moment={film.moment} now={now} />}
      {block.kind === "stack" && <Stack block={block} moment={film.moment} now={now} onSeek={seekByHand} />}
      <div className="hb-motion-player">
        <button type="button" className="hb-motion-play" aria-label={playLabel} onClick={playByHand}>
          <PlayIcon playing={film.playing} />
        </button>
        <input type="range" className="hb-motion-time" min={0} max={last} step={0.01} value={film.moment}
          aria-label="Time" aria-valuetext={now} onChange={(event) => seekByHand(Number(event.target.value))} onKeyDown={onKey}
          style={{ "--hb-motion-done": `${(film.moment / Math.max(1, last)) * 100}%` } as CSSProperties} />
        <span className="hb-motion-now" aria-hidden="true">{now}</span>
      </div>
    </figure>
  );
}

function PlayIcon({ playing }: { playing: boolean }) {
  let path = "M8 5.5v13l11-6.5z";
  if (playing) path = "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z";
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={path} /></svg>;
}

/** How large the words on a film's axes are, in px: a little larger on a story's slide (story.css sets them so). */
function useLabelPx(): number {
  return useContext(SlideRoom) === null ? 11 : 14;
}

/** `share` on a story's slide (where there is room), 1 elsewhere. */
function onASlide(room: number | null, share: number): number {
  return room === null ? 1 : share;
}

/** How tall a film is drawn: a share of its width between a least and a most; on a story's slide, what the slide has
 *  room for.   320 wide → 200 (the least);  500 → 280;  900 → 300 (the most);  on a slide with room for 420 → 420 */
function useFilmHeight(width: number, least: number, most: number, share: number): number {
  const room = useContext(SlideRoom);
  if (room !== null) return room;
  return Math.round(Math.max(least, Math.min(most, width * share)));
}

/** Bars that race: each item's bar grows and shrinks with its value, and moves up as it overtakes. The longest bar
 *  of the moment fills the row, so the leader is always clear. */
function Race({ block, moment, now }: { block: RaceBlock; moment: number; now: string }) {
  const { items, frames, unit } = block;
  const { from, to, share } = framesAt(moment, frames.length);
  const placesFrom = placesOf(frames[from].values), placesTo = placesOf(frames[to].values);
  const decimals = decimalsFor(frames.flatMap((frame) => frame.values.filter((value) => value !== null) as number[]));
  const rows = items.map((name, i) => {
    const reading = readingAt(frames[from].values[i], frames[to].values[i], share);
    const place = between(placesFrom[i], placesTo[i], gently(share));
    return { name, i, reading, place };
  });
  const longest = Math.max(1e-9, ...rows.map((row) => row.reading?.value ?? 0));
  const shownRows = Math.min(items.length, RACE_ROWS);
  // On a story's slide the rows share out the room there is, so a race of four fills it as well as one of ten.
  const room = useContext(SlideRoom);
  let rowPx = ROW_PX;
  if (room !== null) rowPx = Math.round(Math.max(ROW_PX, Math.min(ROW_PX_MOST, room / shownRows)));
  const longestName = Math.max(...items.map((name) => name.length));
  // A unit that is a word ("million") is written once, above the bars; a sign ("₹", "%") stays with each number.
  let unitOnRows = unit;
  if (unitIsAWord(unit)) unitOnRows = undefined;
  const written = (value: number) => formatWithUnit(rounded(value, decimals), unitOnRows);
  // The room every value keeps at the end of its bar: the longest value the film ever writes.
  const widest = Math.max(...frames.flatMap((frame) => frame.values.map((value) => written(value ?? 0).length)));
  // Where the first row starts: under the unit's line when there is one.
  let top = 0;
  if (unitOnRows === undefined && unit) top = UNIT_LINE_PX;
  const style = {
    height: top + shownRows * rowPx, "--hb-motion-row": `${rowPx}px`, "--hb-motion-name-ch": Math.min(14, longestName), "--hb-motion-value-ch": widest,
  } as CSSProperties;
  // Said to a screen reader: the bars that are seen, in the order they stand.
  const said = rows.filter((row) => row.reading && row.reading.shown > 0).sort((a, b) => a.place - b.place)
    .map((row) => `${row.name} ${formatWithUnit(rounded(row.reading!.value, decimals), unit)}`).join(", ");
  return (
    <div className="hb-motion-race" style={style} role="img" aria-label={`${now}: ${said}`}>
      <span className="hb-motion-stamp" aria-hidden="true">{now}</span>
      {unitOnRows === undefined && unit && <span className="hb-motion-unit" aria-hidden="true">{unit}</span>}
      {rows.map((row) => {
        const value = row.reading?.value ?? 0;
        const rowStyle = { transform: `translateY(${top + row.place * rowPx}px)`, opacity: row.reading?.shown ?? 0 };
        return (
          <div key={row.i} className="hb-motion-row" style={rowStyle}>
            <span className="hb-motion-name">{row.name}</span>
            {/* The value is written at the end of its bar, so the corner under the short bars is free for the time. */}
            <span className="hb-motion-track" style={{ "--hb-motion-share": value / longest } as CSSProperties}>
              <span className="hb-motion-bar" style={{ background: colourOf(row.i) }} />
              <span className="hb-motion-value">{written(value)}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Which item of a film is picked (brought forward while the others step back). The pick is the name last tapped,
 * while that item is still there and has others to stand out from: a live update can leave fewer items than the one
 * tapped. `seen` says how much of an item shows: all of it, or a quarter of the others while one is picked.
 *   3 items, the 2nd tapped → picked 1, seen(1) = 1, seen(0) = 0.25;  tapped again → picked null, all seen
 *   1 item → never picked
 */
function usePick(count: number) {
  const [tapped, setTapped] = useState<number | null>(null);
  let picked: number | null = null;
  if (tapped !== null && tapped < count && count > 1) picked = tapped;
  const toggle = (item: number) => setTapped(picked === item ? null : item);
  const seen = (item: number) => {
    if (picked !== null && picked !== item) return 0.25;
    return 1;
  };
  return { picked, toggle, seen };
}

/** The names of a film's items above its drawing, each with its colour and its value of the moment. A tap on a name
 *  picks that item; a tap on it again lets it go. `widest` is the room every value keeps, in letters, so the names
 *  stay put while the numbers run. With one item there is nothing to pick from. */
function Legend({ names, values, widest, picked, seen, onPick }: {
  names: string[]; values: string[]; widest: number; picked: number | null; seen: (item: number) => number; onPick: (item: number) => void;
}) {
  return (
    <div className="hb-motion-legend" style={{ "--hb-motion-value-ch": widest } as CSSProperties}>
      {names.map((name, i) => (
        <button key={i} type="button" className="hb-motion-key" aria-pressed={picked === i} disabled={names.length < 2}
          style={{ opacity: seen(i) }} onClick={() => onPick(i)}>
          <span className="hb-motion-key-mark" style={{ background: colourOf(i) }} aria-hidden="true" />
          <span className="hb-motion-key-name">{name}</span>
          <span className="hb-motion-key-value">{values[i]}</span>
        </button>
      ))}
    </div>
  );
}

/** Lines that draw themselves: each item's line grows from the first frame to the moment, with a dot at its head.
 *  The axes hold every frame, so they stay still while the lines grow. The names stand above the drawing, each with
 *  its value of the moment; a tap on a name brings its line forward and steps the others back. A tap on the drawing
 *  puts the film at that time, so the names carry the values there. */
function Lines({ block, moment, now, onSeek }: { block: LinesBlock; moment: number; now: string; onSeek: (to: number) => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const width = useWidth(box);
  const { items, frames, unit } = block;
  const { picked, toggle, seen } = usePick(items.length);
  const count = frames.length;
  const height = useFilmHeight(width, 200, 300, 0.56);
  const all = frames.flatMap((frame) => frame.values.filter((value) => value !== null) as number[]);
  const scale = scaleOf(all, false);
  const decimals = decimalsFor(all);
  const plot = { left: 46, right: width - 16, top: 18, bottom: height - 26 };
  // The first and last frames stand a little inside the plot, so a head's dot is never cut by its edge.
  const first = plot.left + 8, last = plot.right - 8;
  const place = (at: number, value: number): Point => ({
    x: between(first, last, at / (count - 1)),
    y: between(plot.bottom, plot.top, along(scale, value)),
  });
  // A unit that is a word ("cups") is written once, over the axis; a sign ("₹", "%") stays with each number.
  let unitWithValues = unit;
  let unitOverAxis: string | undefined;
  if (unitIsAWord(unit)) {
    unitWithValues = undefined;
    unitOverAxis = unit;
  }
  const written = (value: number) => formatWithUnit(rounded(value, decimals), unitWithValues);
  // The room every value keeps beside its name, so the names do not shift as the numbers change.
  const widest = Math.max(1, ...all.map((value) => written(value).length));

  const lines = items.map((name, i) => {
    const values = frames.map((frame) => frame.values[i]);
    return { name, i, runs: lineSoFar(values, moment, place), head: headAt(values, moment) };
  });
  // The frames' labels under the axis: as many as fit beside each other.
  const labelPx = useLabelPx();
  const longestLabel = Math.max(...frames.map((frame) => textWidth(frame.label, labelPx)));
  const room = Math.floor((last - first) / (longestLabel + 14)) + 1;
  const labelled = labelsToWrite(count, room);
  const nowX = place(Math.min(moment, count - 1), 0).x;
  const zeroInside = scale.low < 0 && scale.high > 0;

  // The picked line is drawn last, over the ones that stepped back.
  const onTopLast = [...lines].sort((a, b) => Number(a.i === picked) - Number(b.i === picked));
  // Beside each name: its value of the moment, or nothing while it has no reading.
  const beside = lines.map((line) => {
    if (line.head && line.head.shown > 0) return written(line.head.value);
    return "";
  });
  const said = lines.filter((line) => line.head && line.head.shown > 0)
    .map((line) => `${line.name} ${formatWithUnit(rounded(line.head!.value, decimals), unit)}`).join(", ");
  function seekTo(event: MouseEvent<SVGRectElement>) {
    const drawing = event.currentTarget.ownerSVGElement;
    if (!drawing) return;
    const x = event.clientX - drawing.getBoundingClientRect().left;
    onSeek(frameAtX(x, first, last, count));
  }
  return (
    <div className="hb-motion-lines" ref={box}>
      <Legend names={items} values={beside} widest={widest} picked={picked} seen={seen} onPick={toggle} />
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${now}: ${said}`}>
        <text className="hb-motion-stamp" x={plot.right - 4} y={plot.bottom - 10} textAnchor="end" fontSize={Math.min(72, height * 0.3)} aria-hidden="true">{now}</text>
        {scale.ticks.map((tick) => {
          const at = place(0, tick).y;
          let line = "hb-motion-grid";
          if (tick === 0 && zeroInside) line = "hb-motion-axis";
          return (
            <g key={tick} aria-hidden="true">
              <line className={line} x1={plot.left} x2={plot.right} y1={at} y2={at} />
              <text className="hb-motion-tick" x={plot.left - 6} y={at + 4} textAnchor="end">{formatCompact(tick)}</text>
            </g>
          );
        })}
        {unitOverAxis && <text className="hb-motion-axis-name" x={plot.left} y={plot.top - 7} aria-hidden="true">{unitOverAxis}</text>}
        {labelled.map((i) => (
          <text key={i} className="hb-motion-tick" x={place(i, 0).x} y={plot.bottom + 16} textAnchor="middle" aria-hidden="true">{frames[i].label}</text>
        ))}
        <line className="hb-motion-nowline" x1={nowX} x2={nowX} y1={plot.top} y2={plot.bottom} aria-hidden="true" />
        {onTopLast.map((line) => (
          <g key={line.i} style={{ opacity: seen(line.i) }} aria-hidden="true">
            {line.runs.map((run, k) => {
              // A reading with no neighbour is a dot of its own; the head draws the one the line has reached.
              if (run.length === 1) return <circle key={k} cx={run[0].x} cy={run[0].y} r={2} style={{ fill: colourOf(line.i) }} />;
              const points = run.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
              return <polyline key={k} className="hb-motion-line" points={points} style={{ stroke: colourOf(line.i) }} />;
            })}
            {line.head && (
              <circle className="hb-motion-head" cx={place(line.head.at, 0).x} cy={place(0, line.head.value).y} r={4.5}
                style={{ fill: colourOf(line.i), opacity: line.head.shown }} />
            )}
          </g>
        ))}
        {/* The whole plot takes a tap: the film goes to the time under the finger. */}
        <rect className="hb-motion-hit" x={plot.left} width={plot.right - plot.left} y={plot.top} height={plot.bottom - plot.top}
          onClick={seekTo} aria-hidden="true" />
      </svg>
    </div>
  );
}

/** A donut whose slices change: each item's slice is its share of the whole at the moment, in the items' own order
 *  (a slice keeps its place and its colour, so it only grows and shrinks). The time and the whole stand in the
 *  middle; the names above carry each share. A tap on a slice (or on its name) picks it: the others step back and
 *  the middle reads its name and its value. */
function Donut({ block, moment, now }: { block: NumbersBlock; moment: number; now: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  const width = useWidth(box);
  const { items, frames, unit } = block;
  const { picked, toggle, seen } = usePick(items.length);
  const { from, to, share } = framesAt(moment, frames.length);
  const values = valuesBetween(frames[from].values, frames[to].values, share);
  const shares = sharesOf(values);
  // On a story's slide the ring takes the room there is, but for the names above it.
  const size = Math.min(width, Math.round(useFilmHeight(width, 170, 240, 0.62) * onASlide(useContext(SlideRoom), 0.88)));
  const middle = size / 2, outer = size / 2 - 2, inner = outer * 0.64;
  // Each slice starts where the one before it ends.
  let turned = 0;
  const slices = shares.map((part, i) => {
    const start = turned;
    turned += part;
    return { i, path: slicePath(middle, middle, outer, inner, start, turned) };
  });
  const percent = (part: number) => `${Math.round(part * 100)}%`;
  // Beside each name: its share now, or nothing while it has no reading (in the frame the film is at) and no slice.
  const at = frameNear(moment, frames.length);
  const beside = shares.map((part, i) => {
    if (frames[at].values[i] === null && Math.round(part * 100) === 0) return "";
    return percent(part);
  });
  const all = frames.flatMap((frame) => frame.values.filter((value) => value !== null) as number[]);
  const decimals = decimalsFor(all);
  const whole = formatWithUnit(rounded(totalOf(values), decimals), unit);
  // The picked slice's own value, for the middle.
  let pickedValue = "";
  if (picked !== null) {
    pickedValue = formatWithUnit(rounded(values[picked], decimals), unit);
    // No reading is not a zero: a dash stands in, as the name above stands without a share.
    if (beside[picked] === "") pickedValue = "–";
  }
  // A moment when every value is 0 or missing has no slices: a quiet ring stands in, and it is said in words.
  const nothing = totalOf(values) <= 0;
  let said = items.map((name, i) => `${name} ${percent(shares[i])}`).join(", ");
  if (nothing) said = "nothing to show";
  return (
    <div className="hb-motion-donut" ref={box}>
      <Legend names={items} values={beside} widest={4} picked={picked} seen={seen} onPick={toggle} />
      <div className="hb-motion-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${now}: ${said}. All together ${whole}`}>
          {nothing && (
            <circle className="hb-motion-track" cx={middle} cy={middle} r={(outer + inner) / 2} strokeWidth={outer - inner} aria-hidden="true" />
          )}
          {slices.map((slice) => slice.path && (
            <path key={slice.i} className="hb-motion-slice" d={slice.path} style={{ fill: colourOf(slice.i), opacity: seen(slice.i) }}
              onClick={() => toggle(slice.i)} />
          ))}
        </svg>
        <div className="hb-motion-hub" aria-hidden="true">
          <span className="hb-motion-hub-now">{now}</span>
          {picked === null && <span className="hb-motion-hub-whole">{whole}</span>}
          {picked !== null && (
            <>
              <span className="hb-motion-hub-picked">{pickedValue}</span>
              <span className="hb-motion-hub-name">{items[picked]}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Stacked bars that build up: one bar per frame, each item a piece of it in the items' own order from the bottom.
 *  Every bar the film has passed stands; the next one grows. The axis holds the tallest bar, so it stays still. The
 *  names above carry each item's value in the frame the film is at, and that bar wears its total. A tap on a bar
 *  (anywhere in its column) writes its numbers out on a card and stops the film: on the frame it is nearest, for a
 *  bar already standing; on that bar, for one still to come. A second tap puts the card away, and so does the film moving on. */
function Stack({ block, moment, now, onSeek }: { block: NumbersBlock; moment: number; now: string; onSeek: (to: number) => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const width = useWidth(box);
  const { items, frames, unit } = block;
  const { picked, toggle, seen } = usePick(items.length);
  const count = frames.length;
  const height = useFilmHeight(width, 200, 300, 0.56);
  const all = frames.flatMap((frame) => frame.values.filter((value) => value !== null) as number[]);
  const decimals = decimalsFor(all);
  const tallest = Math.max(1e-9, ...frames.map((frame) => totalOf(frame.values)));
  const ticks = niceTicks(0, tallest, 4);
  const top = ticks[ticks.length - 1];
  const plot = { left: 46, right: width - 12, top: 24, bottom: height - 26 };
  const slot = (plot.right - plot.left) / count;
  const bar = Math.max(4, Math.min(46, slot * 0.68));
  const xOf = (frame: number) => plot.left + slot * (frame + 0.5);
  const yOf = (value: number) => between(plot.bottom, plot.top, value / top);
  // A unit that is a word ("cups") is written once, over the axis; a sign ("₹", "%") stays with each number.
  let unitWithValues = unit;
  let unitOverAxis: string | undefined;
  if (unitIsAWord(unit)) {
    unitWithValues = undefined;
    unitOverAxis = unit;
  }
  const written = (value: number) => formatWithUnit(rounded(value, decimals), unitWithValues);
  const widest = Math.max(1, ...all.map((value) => written(value).length));
  const standing = barsStanding(moment, count);
  const at = frameNear(moment, count);
  // Beside each name: its value in the frame the film is at, or nothing where it has no reading.
  const beside = frames[at].values.map((value) => {
    if (value === null) return "";
    return written(value);
  });
  const labelPx = useLabelPx();
  const longestLabel = Math.max(...frames.map((frame) => textWidth(frame.label, labelPx)));
  const room = Math.floor((plot.right - plot.left) / (longestLabel + 10));
  const labelled = labelsToWrite(count, room);
  const total = totalOf(frames[at].values);
  const said = items.map((name, i) => `${name} ${formatWithUnit(rounded(frames[at].values[i] ?? 0, decimals), unit)}`).join(", ");

  // The bar whose numbers are written out on a card.
  const [tapped, setTapped] = useState<TappedBar | null>(null);
  const opened = barOpened(tapped, moment);
  // A film that has moved on forgets the bar: its card does not come back by itself when the film does.
  useEffect(() => {
    if (tapped !== null && barOpened(tapped, moment) === null) setTapped(null);
  }, [tapped, moment]);
  function tapBar(frame: number) {
    if (opened === frame) {
      setTapped(null);
      return;
    }
    // A bar still to come: the film goes to it. A bar already standing: the film stops on the frame it is nearest,
    // every bar it has reached standing whole.
    let when = frameNear(moment, count);
    if (frame > when) when = frame;
    onSeek(when);
    setTapped({ frame, when });
  }
  let tip: Tip | null = null;
  if (opened !== null && opened < count) {
    const rows = [];
    for (let i = 0; i < items.length; i++) {
      const value = frames[opened].values[i];
      if (value !== null) rows.push({ colour: colourOf(i), name: items[i], value: formatWithUnit(rounded(value, decimals), unit) });
    }
    const whole = totalOf(frames[opened].values);
    tip = { x: xOf(opened), y: yOf(whole), title: frames[opened].label, rows };
    if (rows.length > 1) tip.note = `All together ${formatWithUnit(rounded(whole, decimals), unit)}`;
  }
  return (
    <div className="hb-motion-stack" ref={box}>
      <Legend names={items} values={beside} widest={widest} picked={picked} seen={seen} onPick={toggle} />
      {/* The card is placed over the drawing, in the drawing's own measures. */}
      <div className="hb-motion-plot">
        <ChartTip tip={tip} />
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`${now}: ${said}. All together ${formatWithUnit(rounded(total, decimals), unit)}`}>
        <text className="hb-motion-stamp" x={plot.right - 4} y={plot.top + Math.min(72, height * 0.3) * 0.74} textAnchor="end" fontSize={Math.min(72, height * 0.3)} aria-hidden="true">{now}</text>
        {ticks.map((tick) => (
          <g key={tick} aria-hidden="true">
            <line className={tick === 0 ? "hb-motion-axis" : "hb-motion-grid"} x1={plot.left} x2={plot.right} y1={yOf(tick)} y2={yOf(tick)} />
            <text className="hb-motion-tick" x={plot.left - 6} y={yOf(tick) + 4} textAnchor="end">{formatCompact(tick)}</text>
          </g>
        ))}
        {unitOverAxis && <text className="hb-motion-axis-name" x={plot.left} y={plot.top - 10} aria-hidden="true">{unitOverAxis}</text>}
        {labelled.map((i) => (
          <text key={i} className="hb-motion-tick" x={xOf(i)} y={plot.bottom + 16} textAnchor="middle" aria-hidden="true">{frames[i].label}</text>
        ))}
        {frames.map((frame, f) => {
          const grown = standing[f];
          if (grown <= 0) return null;
          return (
            <g key={f} aria-hidden="true">
              {stackOf(frame.values).map((piece, i) => {
                const high = yOf(piece.to * grown), low = yOf(piece.from * grown);
                if (low - high <= 0) return null;
                return <rect key={i} className="hb-motion-piece" x={xOf(f) - bar / 2} width={bar} y={high} height={low - high} style={{ fill: colourOf(i), opacity: seen(i) }} />;
              })}
            </g>
          );
        })}
        {standing[at] > 0 && (
          <text className="hb-motion-total" x={xOf(at)} y={yOf(total * standing[at]) - 6} textAnchor="middle" aria-hidden="true">
            {formatCompact(rounded(total, decimals))}
          </text>
        )}
        {/* Each bar's whole column takes a tap, so a thin bar or a small piece is as easy to hit as a tall one. */}
        {frames.map((_, f) => (
          <rect key={f} className="hb-motion-hit" x={plot.left + slot * f} width={slot} y={plot.top} height={plot.bottom - plot.top}
            onClick={() => tapBar(f)} aria-hidden="true" />
        ))}
        </svg>
      </div>
    </div>
  );
}

/** An axis's name with its unit: {label: "Price", unit: "₹"} → "Price (₹)";  {label: "Rating"} → "Rating" */
function axisName(axis: MotionAxis): string {
  if (axis.label && axis.unit) return `${axis.label} (${axis.unit})`;
  return axis.label ?? axis.unit ?? "";
}

/** One reading in words: ("Price", 140, "₹") → "Price ₹140" */
function readingWords(axis: MotionAxis | undefined, value: number, decimals: number): string {
  const amount = formatWithUnit(rounded(value, decimals), axis?.unit);
  if (axis?.label) return `${axis.label} ${amount}`;
  return amount;
}

/** Bubbles that move over two axes and grow or shrink with their size. The axes hold every frame, so they stay
 *  still while the bubbles move. A tap on a bubble follows it: the others step back, its path so far is drawn, and
 *  its readings are written under the drawing. */
function Bubbles({ block, moment, now, playing }: { block: BubblesBlock; moment: number; now: string; playing: boolean }) {
  const box = useRef<HTMLDivElement | null>(null);
  const width = useWidth(box);
  const [picked, setPicked] = useState<number | null>(null);
  const { items, frames, x, y, size } = block;
  const height = useFilmHeight(width, 220, 340, 0.62);
  const all = frames.flatMap((frame) => frame.values.filter((value) => value !== null) as Bubble[]);
  const xScale = scaleOf(all.map((bubble) => bubble.x), x.log === true);
  const yScale = scaleOf(all.map((bubble) => bubble.y), false);
  const largest = Math.max(0, ...all.map((bubble) => bubble.size ?? 0));
  const biggest = Math.max(12, Math.min(30, width / 16));
  // The plot keeps the biggest bubble's radius free inside its edges, so no bubble is cut off.
  const plot = { left: 46, right: width - 12, top: 14, bottom: height - 34 };
  const inner = { left: plot.left + biggest, right: plot.right - biggest, top: plot.top + biggest, bottom: plot.bottom - biggest };
  const place = (bubble: Bubble) => ({
    cx: between(inner.left, inner.right, along(xScale, bubble.x)),
    cy: between(inner.bottom, inner.top, along(yScale, bubble.y)),
  });
  const { from, to, share } = framesAt(moment, frames.length);
  const dots = items.map((name, i) => {
    const at = bubbleAt(frames[from].values[i], frames[to].values[i], share, place);
    if (!at) return null;
    return { name, i, ...at, r: radiusOf(at.size, largest, biggest) };
  }).filter((dot) => dot !== null);
  // The items that grow biggest are drawn first, so a small bubble is rarely hidden under a big one. The order is
  // one for the whole film (by each item's biggest size in any frame): a bubble that has the keyboard's focus keeps
  // it while the film plays, which it would lose if the bubbles were put in a new order at every moment.
  const biggestEver = items.map((_, i) => Math.max(0, ...frames.map((frame) => frame.values[i]?.size ?? 0)));
  const drawn = [...dots].sort((a, b) => biggestEver[b.i] - biggestEver[a.i] || a.i - b.i);

  // A name beside each bubble, the bigger ones first; a name that would lie on one already written is left out (the
  // picked one is always written).
  const names: { i: number; x: number; y: number; anchor: "start" | "end"; left: number; right: number }[] = [];
  const pickedFirst = [...drawn].sort((a, b) => Number(b.i === picked) - Number(a.i === picked));
  for (const dot of pickedFirst) {
    const wide = textWidth(dot.name, 11);
    let left = dot.cx + dot.r + 4;
    let anchor: "start" | "end" = "start";
    if (left + wide > plot.right) {
      left = dot.cx - dot.r - 4 - wide;
      anchor = "end";
    }
    const taken = names.some((other) => Math.abs(other.y - dot.cy) < 15 && left < other.right + 4 && other.left < left + wide + 4);
    if (taken && dot.i !== picked) continue;
    let at = left;
    if (anchor === "end") at = left + wide;
    names.push({ i: dot.i, x: at, y: dot.cy, anchor, left, right: left + wide });
  }

  // The picked bubble's path: where it has been in every frame up to now, then where it is.
  const follow = dots.find((dot) => dot.i === picked);
  let path = "";
  if (follow) {
    const been = frames.slice(0, from + 1).map((frame) => frame.values[follow.i]).filter((value) => value !== null).map((value) => place(value as Bubble));
    path = [...been, { cx: follow.cx, cy: follow.cy }].map((point) => `${point.cx.toFixed(1)},${point.cy.toFixed(1)}`).join(" ");
  }
  const xDecimals = decimalsFor(all.map((bubble) => bubble.x)), yDecimals = decimalsFor(all.map((bubble) => bubble.y));
  const sizeDecimals = decimalsFor(all.map((bubble) => bubble.size ?? 0));
  let readout = "Tap a bubble to follow it.";
  if (follow) {
    const parts = [follow.name, readingWords(x, follow.x, xDecimals), readingWords(y, follow.y, yDecimals)];
    if (follow.size !== undefined) parts.push(readingWords(size, follow.size, sizeDecimals));
    readout = parts.join(" · ");
  }
  const toggle = (item: number) => setPicked(picked === item ? null : item);
  const said = `${block.title ?? "Bubbles"}: ${items.length} items, ${axisName(y)} against ${axisName(x)}, at ${now}`;
  return (
    <div className="hb-motion-bubbles" ref={box}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={said}>
        <text className="hb-motion-stamp" x={plot.right - 8} y={plot.bottom - 12} textAnchor="end" fontSize={Math.min(76, height * 0.3)} aria-hidden="true">{now}</text>
        {yScale.ticks.map((tick) => {
          const at = between(inner.bottom, inner.top, along(yScale, tick));
          return (
            <g key={tick} aria-hidden="true">
              <line className="hb-motion-grid" x1={plot.left} x2={plot.right} y1={at} y2={at} />
              <text className="hb-motion-tick" x={plot.left - 6} y={at + 4} textAnchor="end">{formatCompact(tick)}</text>
            </g>
          );
        })}
        {xScale.ticks.map((tick) => {
          const at = between(inner.left, inner.right, along(xScale, tick));
          return <text key={tick} className="hb-motion-tick" x={at} y={plot.bottom + 16} textAnchor="middle" aria-hidden="true">{formatCompact(tick)}</text>;
        })}
        <line className="hb-motion-axis" x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} aria-hidden="true" />
        <text className="hb-motion-axis-name" x={plot.left} y={plot.top - 2} aria-hidden="true">{axisName(y)}</text>
        <text className="hb-motion-axis-name" x={plot.right} y={height - 4} textAnchor="end" aria-hidden="true">{axisName(x)}</text>
        {path && <polyline className="hb-motion-path" points={path} style={{ stroke: colourOf(follow!.i) }} aria-hidden="true" />}
        {drawn.map((dot) => {
          let opacity = dot.shown;
          if (picked !== null && picked !== dot.i) opacity = dot.shown * 0.3;
          return (
            <circle key={dot.i} className="hb-motion-bubble" cx={dot.cx} cy={dot.cy} r={dot.r} style={{ fill: colourOf(dot.i), opacity }}
              role="button" tabIndex={0} aria-pressed={picked === dot.i}
              aria-label={`${dot.name}: ${readingWords(x, dot.x, xDecimals)}, ${readingWords(y, dot.y, yDecimals)}`}
              onClick={() => toggle(dot.i)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                toggle(dot.i);
              }} />
          );
        })}
        {names.map((name) => {
          const dot = dots.find((one) => one.i === name.i)!;
          let opacity = dot.shown;
          if (picked !== null && picked !== name.i) opacity = dot.shown * 0.4;
          return <text key={name.i} className="hb-motion-label" x={name.x} y={name.y + 4} textAnchor={name.anchor} style={{ opacity }} aria-hidden="true">{dot.name}</text>;
        })}
      </svg>
      {/* Read out when it changes, but not at every moment of a playing film. */}
      <p className="hb-motion-readout" aria-live={playing ? "off" : "polite"}>{readout}</p>
    </div>
  );
}
