// A story: slides shown one at a time, like a presentation. In a reply it is a card with a 16:9 slide in it (an upright
// one on a phone); "Present" shows the same story over the whole screen, where it can also play itself. Each slide is a
// stage measured in units of its own width (layouts.ts), so it looks the same at every size; how it is laid out is
// decided from what is on it. The slides lie on each other in a stack that stays in place, while a row under it
// scrolls: a swipe moves that row and the slides fade with the finger; a key, an arrow or a tap moves it at once and
// the slides change in story.css. A thin line on top says where you are (a tap on a piece of it goes there).
// The slide shown is "on": its picture moves (story.css starts every motion from data-on). On the full screen a slide's
// points arrive one for each press. The root carries data-at, the slide it rests on, so a host can follow it (to make a
// sound as it settles, say). The decisions are in deck.ts, layouts.ts, themes.ts and show.ts.
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import type { DrawChildren } from "../../core/types";
import { useStoredValue } from "../../core/blockState";
import { BlockActions } from "../../host/actions";
import { InfoBoard, useInfoBoard } from "../../core/info/InfoBoard";
import { BoardInfoPanel } from "../../core/info/InfoPanel";
import { BoardInfoSheet } from "../../core/info/InfoSheet";
import { isTopLayer, popLayer, pushLayer } from "../../core/overlays";
import { RenderCapabilities, useRemoteImages } from "../../core/renderCapabilities";
import { formatWithUnit } from "../../lib/format";
import { Icon } from "../../lib/Icon";
import { InlineText } from "../../lib/InlineText";
import { lessMotion } from "../../lib/motion";
import {
  alongLine, barShare, barsStacked, countAt, endValueShows, labelBeside, LINE_BOX, linePoints, progressOf,
  shownAt, slideAt,
} from "./deck";
import {
  figureUnits, fittedTo, isBeside, layoutOf, pixelOf, pointsOf, roomOf, timelineSet, unitOf, type Layout, type Shape,
} from "./layouts";
import { SlideOn, SlideRoom } from "./onSlide";
import { backgroundsAbove, groundOf, playMs, pointMs, stayMs } from "./show";
import { VideoStarts } from "../video/place";
import { firstTheme, isFlooded, themeOf, type Theme } from "./themes";
import { ThemePicker } from "./ThemePicker";
import type { StoryBar, StoryBlock, StoryPicture, StoryPoint, StorySlide, StoryStop } from "./read";
import { usesArrowKeys } from "../../lib/keys";

/** How long the row must be still before it counts as resting, in ms: longer than the gap between two scroll events
 *  of one swipe, shorter than a person notices. */
const REST_MS = 110;
/** How long a line takes to draw itself, and how long after its slide arrives it begins, in ms (story.css uses the
 *  same two for the line; here they time the mark that lands as the line reaches it). */
const DRAW_MS = 1600, DRAW_AFTER_MS = 200;
/** Every point of a slide is out. */
const ALL = 99;
/** A slide narrower than this, in px, is drawn upright. */
const TALL_UNDER = 560;

/** A style that hands a drawing its place in a row, for the delays in story.css. */
function place(index: number): CSSProperties {
  return { "--hb-story-i": index } as CSSProperties;
}

/** Hands every slide of a stack how much of it shows, as --hb-story-shown (story.css fades by it). */
function showSlides(stack: HTMLElement, progress: number) {
  Array.from(stack.children).forEach((slide, i) => {
    (slide as HTMLElement).style.setProperty("--hb-story-shown", String(shownAt(i, progress)));
  });
}

/** Asks for the whole screen, not only the window, as a presentation does. The page asks for itself before the dialog is
 *  opened: a dialog can't, and one opened first would be covered. Where that is refused or unknown (an iPhone, some
 *  apps) the dialog fills the window. `then` runs once that is settled (told whether the story now has a whole screen of
 *  its own to give back), at once where there is nothing to wait for;
 *  a browser inside another app can leave the question unanswered, so it is not waited for longer than SCREEN_WAIT_MS. */
function fillTheScreen(then: (filled: boolean) => void) {
  const page = document.documentElement;
  if (typeof page.requestFullscreen !== "function" || document.fullscreenElement) {
    then(false);
    return;
  }
  let settled = false;
  const settle = (filled: boolean) => {
    if (settled) return;
    settled = true;
    window.clearTimeout(timer);
    then(filled);
  };
  const timer = window.setTimeout(() => settle(false), SCREEN_WAIT_MS);
  page.requestFullscreen().then(() => settle(true), () => settle(false));
}
const SCREEN_WAIT_MS = 800;
/** Presenting, the bars over the slide go away this long after the mouse, a finger or a button was last used. */
const IDLE_MS = 2500;
/** What uses Space, Enter, Home and End itself: on it, those keys do not turn the slide. */
const USES_KEYS = "button, a, summary, [role=button], [role=slider], [role=checkbox], [role=switch], [role=radio], [role=tab], [role=option]";

/** How the slide shown was reached: forward and its words arrive one after another; back, by a jump or by a swipe and
 *  it is there complete. `left` is the slide that is leaving, which fades out under it. */
type Arrival = { how: "forward" | "back" | "jump" | "swipe"; left: number | null };
/** The slide's stage as measured: its shape and size in px. Before it is laid out: wide, with no size. */
type Stage = { shape: Shape; width: number; height: number };

/** A story shown full screen: the slide it opens on, the colour of the screen behind it, and whether it `filled` the
 *  whole screen for itself (and so gives it back when it is left). */
type Showing = { startAt: number; ground: string; filled: boolean };
/** What a Deck is given beside the story: `draw` for the blocks on its slides, the theme and how to change it, and for
 *  the full-screen one, how it is `showing` and what to call with the slide it was on when it is left. */
type DeckProps = StoryBlock & {
  draw: DrawChildren; theme: Theme; pickTheme: (theme: Theme) => void; showing?: Showing; onLeave?: (leftOn: number) => void;
};

export function Story(block: StoryBlock & { draw: DrawChildren }) {
  const [picked, setPicked] = useStoredValue<Theme | null>({
    door: "identity",
    field: ".theme",
    initial: () => null,
    revive: (saved) => themeOf(saved) ?? null,
    stored: (value) => value,
  });
  return <Deck {...block} theme={picked ?? firstTheme(block)} pickTheme={(theme) => setPicked(theme, true)} />;
}

/** The story itself. In a reply it is a card; "Present" opens a second one over the whole screen (`showing`), which
 *  starts on the slide the card was on and hands back the slide it was left on. */
function Deck({ title, slides, transition, draw, theme, pickTheme, showing, onLeave }: DeckProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const screen = useRef<HTMLDialogElement | null>(null);
  const track = useRef<HTMLDivElement | null>(null);
  const stack = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState(showing?.startAt ?? 0);
  const [arrival, setArrival] = useState<Arrival>({ how: "forward", left: null });
  // Full screen only: how many of the slide's points are out.
  const [out, setOut] = useState(ALL);
  const [stage, setStage] = useState<Stage>({ shape: "wide", width: 0, height: 0 });
  // The full-screen story this card has opened, if it has, and how many times one has been closed.
  const [shown, setShown] = useState<Showing | null>(null);
  const [closed, setClosed] = useState(0);
  // Full screen only: the story moves on by itself.
  const [playing, setPlaying] = useState(false);
  // Full screen only: nobody has touched it for a while, so only the slide shows.
  const [idle, setIdle] = useState(false);
  // The screen's place among the layers over the page (core/overlays.ts), and whether the whole screen is ours.
  const layer = useRef(0);
  const pressedUnderALayer = useRef(false);
  const pageTookTheKey = useRef(false);
  const filled = useRef(showing?.filled ?? false);
  const count = slides.length;
  // A live update can leave fewer slides than the row had been swiped past: it then rests on the last one.
  const resting = Math.min(at, count - 1);
  const fullScreen = showing !== undefined;
  const layouts = slides.map((slide, i) => layoutOf(slide, i, count));
  const points = pointsOf(slides[resting]).length;
  const pointsOut = Math.min(out, points);
  // The slide it rests on, for the scroll handler, which outlives a drawing.
  const restingNow = useRef(resting);
  restingNow.current = resting;
  const leaveNow = useRef(leave);
  leaveNow.current = leave;

  // Full screen: it opens over everything as it is drawn, on the slide the card was on, with the keys ready.
  const startAt = showing?.startAt;
  useLayoutEffect(() => {
    const box = screen.current;
    if (startAt === undefined || !box) return;
    if (typeof box.showModal === "function") {
      if (!box.open) box.showModal();
    } else {
      box.setAttribute("open", "");   // a browser without modal dialogs still shows it, over the page
    }
    const el = track.current;
    if (el) {
      el.scrollLeft = startAt * el.clientWidth;
      el.focus({ preventScroll: true });
    }
    // The screen is one layer among the overlays (core/overlays.ts). Escape closes a modal dialog by itself; while
    // something lies over the story (a chart's detail, a photo), the key is that layer's, and the dialog must not
    // take it too. Stopping the key's default here keeps the dialog open; the layer on top still hears the key.
    const mine = pushLayer();
    layer.current = mine;
    const keepOpenUnderALayer = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !isTopLayer(mine)) event.preventDefault();
    };
    // A press that closes what lies over the slide (a panel of details) is not also a tap on the slide (onTap). Heard
    // before that layer hears it, while it is still up.
    const noteWhatItMeets = () => { pressedUnderALayer.current = !isTopLayer(mine); };
    window.addEventListener("keydown", keepOpenUnderALayer, true);
    window.addEventListener("pointerdown", noteWhatItMeets, true);
    return () => {
      window.removeEventListener("keydown", keepOpenUnderALayer, true);
      window.removeEventListener("pointerdown", noteWhatItMeets, true);
      popLayer(mine);
      if (typeof box.close === "function" && box.open) box.close();
    };
  }, [startAt]);

  // Leaving the whole screen (Escape, there) ends the presentation, and ending it gives the screen back. The browser
  // takes that Escape for itself, so with something open over the slide (a chart's detail, the themes) it stays, in the
  // window. A page that fills the screen only after the dialog opened lies over it: opened again, the dialog is on top.
  useEffect(() => {
    if (startAt === undefined) return;
    // A video on a slide can take the whole screen too. That is not the page doing it, and giving it back (Escape gives
    // back both) does not end the presentation.
    let videoHadIt = false;
    const changed = () => {
      const box = screen.current;
      const onVideo = document.fullscreenElement !== null && box?.contains(document.fullscreenElement) === true;
      const afterVideo = videoHadIt;
      videoHadIt = onVideo;
      if (onVideo) return;
      if (!document.fullscreenElement) {
        const was = filled.current;
        filled.current = false;
        if (was && !afterVideo && isTopLayer(layer.current) && !box?.querySelector("[aria-expanded=true][aria-controls]")) leaveNow.current();
      } else if (!filled.current && box?.open && typeof box.showModal === "function") {
        filled.current = true;
        box.close();
        box.showModal();
        track.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (filled.current && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [startAt]);

  // Presenting, the bars over the slide show while they are used and then go, with the pointer.
  useEffect(() => {
    const box = screen.current;
    if (startAt === undefined || !box) return;
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    box.addEventListener("pointermove", wake);
    box.addEventListener("pointerdown", wake);
    return () => {
      window.clearTimeout(timer);
      box.removeEventListener("pointermove", wake);
      box.removeEventListener("pointerdown", wake);
    };
  }, [startAt]);

  // The stage is measured before it is first painted, and again whenever its room changes; everything on a slide is
  // sized from it. A stage that changed size keeps the slide it was on.
  useLayoutEffect(() => {
    const el = track.current;
    const card = el?.parentElement;
    if (!el || !card) return;
    const measure = () => {
      const room = card.clientWidth;
      if (room <= 0) return;
      let shape: Shape = "wide";
      if (room < TALL_UNDER) shape = "tall";
      // The shape decides the stage's height, so it is on the card before the stage is measured.
      card.dataset.shape = shape;
      const width = el.clientWidth, height = el.clientHeight;
      setStage((before) => {
        if (before.shape === shape && before.width === width && before.height === height) return before;
        return { shape, width, height };
      });
      el.scrollLeft = restingNow.current * width;
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(measure);
    watch.observe(card);
    return () => watch.disconnect();
  }, []);

  // The slide it rests on follows the row as it is swiped, once the row is still; the fade follows every move of it.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let timer = 0;
    const settle = () => {
      const to = slideAt(el.scrollLeft, el.clientWidth, count);
      if (to === restingNow.current) return;   // moved by go(), or swiped back to where it was
      setArrival({ how: "swipe", left: null });
      setOut(ALL);
      setAt(to);
    };
    const onScroll = () => {
      if (stack.current) showSlides(stack.current, progressOf(el.scrollLeft, el.clientWidth, 0));
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, REST_MS);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, [count]);

  // The stack shows the right slide from the first paint, and after its slides change.
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || !stack.current) return;
    showSlides(stack.current, progressOf(el.scrollLeft, el.clientWidth, resting));
  }, [count, resting]);

  // A tap or a key says where to go; the row is put there at once and the slides change in story.css. Focus that sat
  // inside a slide (on its button) moves to the row, so it is never left on a slide that is no longer shown.
  function go(index: number, how: "forward" | "back" | "jump" = "jump") {
    const to = Math.max(0, Math.min(count - 1, index));
    if (to !== resting) setArrival({ how, left: resting });
    // Forward on the full screen, a slide's first point comes with it and the others wait for a press.
    if (how === "forward" && fullScreen) setOut(1);
    else setOut(ALL);
    setAt(to);
    const el = track.current;
    if (!el) return;
    const focused = document.activeElement;
    if (to !== resting && focused && focused !== el && el.contains(focused)) el.focus({ preventScroll: true });
    el.scrollLeft = to * el.clientWidth;
  }
  function next() {
    if (fullScreen && pointsOut < points) setOut(pointsOut + 1);
    else if (resting < count - 1) go(resting + 1, "forward");
  }
  function previous() {
    if (fullScreen && points > 1 && pointsOut > 1) setOut(pointsOut - 1);
    else if (resting > 0) go(resting - 1, "back");
  }

  // Playing: each point has its time, then the slide stays long enough to be read (show.ts), then the next comes; the
  // last one ends it.
  let wait = stayMs(slides[resting]);
  if (pointsOut < points) wait = pointMs(pointsOf(slides[resting])[pointsOut - 1]);
  useEffect(() => {
    if (!playing) return;
    let timer = window.setTimeout(moveOn, wait);
    function moveOn() {
      // Nobody is looking at the slide: the page is hidden, or a chart's detail lies over it. It waits; and for a video
      // that was already playing on it when "Play" was pressed.
      const onVideo = stack.current?.querySelector('.hb-video[data-playing="true"]:not([data-ended="true"])');
      if (document.hidden || onVideo || !isTopLayer(layer.current)) timer = window.setTimeout(moveOn, 1000);
      else if (resting >= count - 1 && pointsOut >= points) setPlaying(false);
      else next();
    }
    return () => window.clearTimeout(timer);
    // next is a new function every render; the slide it rests on and its points are what the wait follows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, resting, count, wait, pointsOut, points]);

  function onKey(event: KeyboardEvent<HTMLElement>) {
    // A block on the slide that used the key itself (a chart stepping to its next bar) keeps it.
    if (event.defaultPrevented && !pageTookTheKey.current) return;
    const target = event.target as Element;
    if (usesArrowKeys(target)) return;
    if (event.key === "ArrowRight") next();
    else if (event.key === "ArrowLeft") previous();
    // The keys a presenter's clicker sends, and the ones a presentation answers to. In a reply they stay the page's.
    else if (!fullScreen) return;
    else if (event.key === "PageDown") next();
    else if (event.key === "PageUp") previous();
    else if (event.key === "Home" && !target.closest(USES_KEYS)) go(0);
    else if (event.key === "End" && !target.closest(USES_KEYS)) go(count - 1);
    else if ((event.key === " " || event.key === "Enter") && !target.closest(USES_KEYS)) {
      if (event.shiftKey) previous();
      else next();
    } else return;
    event.preventDefault();
  }

  // On the full screen a tap on the slide goes on, and one on its left third goes back; a tap on a block, a button or
  // selected words is for them.
  function onTap(event: MouseEvent<HTMLDivElement>) {
    if (!fullScreen || event.defaultPrevented) return;
    if (pressedUnderALayer.current && isTopLayer(layer.current)) return;   // the press closed what lay over the slide
    const target = event.target as Element;
    if (target.closest("button, a, input, select, textarea, summary, .hb-story-block")) return;
    if (window.getSelection()?.toString()) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) previous();
    else next();
  }

  // "Present": the full-screen story opens on this slide, over the page's own ground; this card waits behind it,
  // and goes to the slide the other was left on.
  function present() {
    const el = root.current;
    if (!el) return;
    const ground = groundOf(backgroundsAbove(el.parentElement ?? el), getComputedStyle(el.parentElement ?? el).color);
    fillTheScreen((whole) => setShown({ startAt: resting, ground, filled: whole }));
  }
  // The full-screen story was left: the card goes to the slide it was on. Its slides are drawn afresh (`closed` is
  // in their keys), so a block on one (a checklist, a form) shows what was done to its twin on the full screen.
  function leftFullScreen(leftOn: number) {
    setShown(null);
    setClosed(closed + 1);
    go(leftOn);
    // The page may have scrolled behind the screen (Hermes scrolls the chat on Page Down): back to the card.
    root.current?.scrollIntoView?.({ block: "nearest" });
  }
  function leave() {
    onLeave?.(resting);
  }
  // A video started on a slide takes its own time: the story no longer moves on by itself.
  const stopPlaying = useCallback(() => setPlaying(false), []);
  function playOrPause() {
    // Play on the last slide starts the story over.
    if (!playing && resting >= count - 1) go(0);
    setPlaying(!playing);
  }

  const name = title ?? "Story";
  let sections = 0;
  // While its full-screen story is open, the card's own slides rest: nothing plays behind the screen.
  const slideViews = slides.map((slide, i) => {
    if (layouts[i] === "section") sections += 1;
    const on = i === resting && shown === null;
    let pointsHere = ALL;
    if (on && fullScreen) pointsHere = pointsOut;
    return (
      <Slide key={`${i}-${closed}`} slide={slide} on={on} index={i} count={count} deckTitle={title} layout={layouts[i]}
        section={sections} stage={stage} out={pointsHere} steps={fullScreen} arrival={on ? arrival.how : undefined}
        leaving={arrival.left === i && i !== resting} theme={theme} draw={draw} />
    );
  });
  const flooded = isFlooded(theme, layouts[resting]);
  let className = "hb-story";
  if (fullScreen) className = "hb-story hb-story-showing";
  // Ink is dark on a light page too: what it draws takes its dark colours, as under the page's own dark mode. (On the
  // card, not on the root: the full-screen story is drawn inside the root and has a theme of its own.)
  let cardClass = "hb-story-card";
  if (theme === "ink" || flooded) cardClass = "hb-story-card dark";
  let trackKeys: typeof onKey | undefined = onKey;
  if (fullScreen) trackKeys = undefined;   // the whole screen hears them (the dialog, below)
  const opensWithItsTitle = slides[0].cover || layouts[0] === "title";
  let said = `Slide ${resting + 1} of ${count}: ${slides[resting].title}`;
  if (fullScreen && points > 1) said += `, point ${pointsOut} of ${points}`;
  const story = (
    <div className={className} data-at={resting} data-playing={playing} data-deck={theme} data-flood={flooded} data-idle={fullScreen && idle} ref={root}>
      {title && !fullScreen && !opensWithItsTitle && <div className="hb-card-title">{title}</div>}
      <div className={cardClass} role="group" aria-roledescription="story" aria-label={name}>
        <div className="hb-story-progress">
          {slides.map((slide, i) => {
            let piece = "hb-story-seg";
            if (i < resting || (i === resting && !playing)) piece = "hb-story-seg hb-story-seg-done";
            // While it plays, the piece of the slide shown fills as its time runs.
            if (i === resting && playing) piece = "hb-story-seg hb-story-seg-filling";
            return (
              <button key={i} type="button" className={piece} style={{ "--hb-story-stay": `${playMs(slides[resting])}ms` } as CSSProperties}
                aria-label={`Slide ${i + 1} of ${count}: ${slide.title}`} aria-current={i === resting} onClick={() => go(i)} />
            );
          })}
          {fullScreen && (
            <button type="button" className="hb-story-arrow hb-story-close" aria-label="Close" onClick={leave}><Cross /></button>
          )}
        </div>
        <div className="hb-story-track" ref={track} role="group" tabIndex={0} onKeyDown={trackKeys} onClick={onTap}
          data-transition={transition ?? "slide"} style={{ "--hb-story-count": count, "--hb-story-u": `${unitOf(stage.width, stage.shape)}px` } as CSSProperties}
          aria-label={`${name}. The arrow keys move between slides.`}>
          <VideoStarts.Provider value={stopPlaying}><div className="hb-story-stack" ref={stack}>{slideViews}</div></VideoStarts.Provider>
          {/* Under the stack: one empty pane per slide, for the row to scroll over and stop at. */}
          {slides.map((_, i) => <div key={i} className="hb-story-pane" style={{ gridColumn: i + 1 }} aria-hidden="true" />)}
        </div>
        {/* Said to a screen reader as the story moves, on a phone too (where the row under it is not shown). */}
        <span className="hb-story-live" aria-live="polite">{said}</span>
        <div className="hb-story-nav">
          <span className="hb-story-count" aria-hidden="true">{resting + 1} of {count}</span>
          <ThemePicker theme={theme} pick={pickTheme} />
          {!fullScreen && (
            <button type="button" className="hb-story-present" onClick={present}><Corners />Present</button>
          )}
          {fullScreen && (
            <button type="button" className="hb-story-present" aria-pressed={playing} onClick={playOrPause}>
              {playing ? "Pause" : "Play"}
            </button>
          )}
          <button type="button" className="hb-story-arrow" aria-label="Previous slide" disabled={resting === 0 && (!fullScreen || pointsOut <= 1)} onClick={previous}>
            <Chevron back />
          </button>
          <button type="button" className="hb-story-arrow" aria-label="Next slide" disabled={resting === count - 1 && pointsOut >= points} onClick={next}>
            <Chevron />
          </button>
        </div>
      </div>
      {shown && (
        <Deck title={title} type="story" slides={slides} transition={transition} draw={draw} theme={theme} pickTheme={pickTheme}
          showing={shown} onLeave={leftFullScreen} />
      )}
    </div>
  );
  if (!showing) return story;
  // The full screen keeps details of its own (InfoBoard), drawn inside it: the board's panel lies under it, where
  // nobody sees it. Escape closes a modal dialog by itself (onCancel); the story is closed our way, so the card learns
  // the slide.
  // The keys work wherever the focus is, but in open details they are the details'. A press on an empty corner puts the
  // focus on the dialog (tabIndex), not on the page behind it, where no key would be heard.
  return (
    <InfoBoard boardRef={screen}>
      {/* data-overlay-surface is Hermes' own mark for what covers its window: with it, a space or a letter pressed here is
          not typed into the message box behind. */}
      <dialog className="hb-story-show" ref={screen} tabIndex={-1} aria-label={name} data-overlay-surface=""
        style={{ "--hb-story-ground": showing.ground } as CSSProperties}
        // Hermes scrolls the chat on Page Down and Page Up, wherever they are pressed, and marks them as used before they
        // arrive here. They are what a clicker sends, so on the full screen they move the slides all the same.
        onKeyDownCapture={(event) => {
          const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
          pageTookTheKey.current = event.defaultPrevented && plain && (event.key === "PageDown" || event.key === "PageUp");
        }}
        onKeyDown={(event) => {
          if (!(event.target as Element).closest("[role=dialog]")) onKey(event);
        }}
        onCancel={(event) => {
          event.preventDefault();
          // A video on the slide has the whole screen: Escape gives that back first.
          if (screen.current?.contains(document.fullscreenElement)) document.exitFullscreen().catch(() => {});
          else leave();
        }}
        // Closed some other way (a host's own close): the card must still learn of it. A close that arrives after the
        // dialog was opened again (as a development build does on purpose) is not one.
        onClose={(event) => {
          if (!event.currentTarget.open) leave();
        }}>
        <DetailsOfThisSlide at={resting} />
        {story}
        <BoardInfoPanel />
        <BoardInfoSheet />
      </dialog>
    </InfoBoard>
  );
}

/** Closes open details when the slide they belong to is left. */
function DetailsOfThisSlide({ at }: { at: number }) {
  const { close } = useInfoBoard();
  useEffect(() => close(), [at, close]);
  return null;
}

function Cross() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
  );
}

/** Four corners: the sign for "full screen". */
function Corners() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
  );
}

function Chevron({ back = false }: { back?: boolean }) {
  let path = "m9 5 7 7-7 7";
  if (back) path = "m15 5-7 7 7 7";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
  );
}

/** Where what is on a slide ends, in px from the slide's top. Read from where things are laid out, not from what can be
 *  scrolled: things on their way in are drawn a little lower than their place, and that is not a slide too full. */
function contentBottom(body: HTMLElement): number {
  let bottom = 0;
  for (const part of body.querySelectorAll<HTMLElement>(":scope > *, :scope > .hb-story-blocks > *")) {
    // (The room round the blocks is stretched to the slide: what counts is the blocks in it.)
    if (part.classList.contains("hb-story-blocks")) continue;
    bottom = Math.max(bottom, part.offsetTop + part.offsetHeight);
  }
  return bottom;
}

/** What a slide is given: `out` is how many of its points are out, `steps` whether they wait for a press. */
type SlideProps = {
  slide: StorySlide; on: boolean; index: number; count: number; deckTitle?: string; layout: Layout; section: number; stage: Stage;
  out: number; steps: boolean; arrival?: Arrival["how"]; leaving: boolean; theme: Theme; draw: DrawChildren;
};

/** One slide, laid out by its layout (layouts.ts), with the story's title and the slide's number at its foot. A slide
 *  too full for its stage is set tighter once; if that is not enough it scrolls. A slide that is not shown is hidden
 *  from screen readers, from the Tab key and from taps (`inert`). */
function Slide({ slide, on, index, count, deckTitle, layout, section, stage, out, steps, arrival, leaving, theme, draw }: SlideProps) {
  const body = useRef<HTMLDivElement | null>(null);
  // "fits", or set tighter ("dense"), or set tighter and still too tall ("scrolls").
  const [fit, setFit] = useState<"fits" | "dense" | "scrolls">("fits");
  const dense = fit !== "fits";
  // How often what is on the slide has changed size: a photo that came, another typeface.
  const [resized, setResized] = useState(0);

  // Whether it is too full is known once its blocks have been drawn at their real width: two frames after it is laid
  // out. Measured afresh when the stage or the theme changes, and once more whenever what is on it changes size (then it
  // is only ever set tighter, so it can't go back and forth).
  useEffect(() => { setFit("fits"); }, [stage.width, stage.height, theme]);
  useEffect(() => {
    const el = body.current;
    if (!on || !el || typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(() => setResized((times) => times + 1));
    for (const part of el.querySelectorAll(":scope > *, :scope > .hb-story-blocks > *")) watch.observe(part);
    return () => watch.disconnect();
  }, [on, slide]);
  useEffect(() => {
    if (fit === "scrolls" || stage.width === 0) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const el = body.current;
        if (!el) return;
        const tooTall = contentBottom(el) > el.clientHeight + 2;
        if (fit === "fits" && (tooTall || el.scrollWidth > el.clientWidth + 2)) setFit("dense");
        else if (fit === "dense" && tooTall) setFit("scrolls");
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [fit, on, stage.width, stage.height, theme, resized]);

  const points = pointsOf(slide);
  const beside = isBeside(slide);
  const words = slide.text && <p className="hb-story-text"><InlineText text={slide.text} /></p>;
  const button = slide.button && <SlideButton button={slide.button} on={on} />;
  let inside;
  if (layout === "number" && slide.picture?.kind === "figure") {
    const { value, unit, label } = slide.picture;
    const size = { "--hb-story-size": figureUnits(formatWithUnit(value, unit), stage.shape) } as CSSProperties;
    inside = (
      <>
        <h3 className="hb-story-title">{slide.title}</h3>
        <div className="hb-story-figure" style={size}>
          <span className="hb-story-figure-number"><Counting to={value} unit={unit} on={on} /></span>
          <span className="hb-story-figure-rule" aria-hidden="true" />
          {label && <span className="hb-story-figure-label">{label}</span>}
        </div>
        {words}
        {button}
      </>
    );
  } else if (layout === "title" || layout === "section" || layout === "statement") {
    inside = (
      <div className="hb-story-words">
        {slide.picture?.kind === "icon" && <IconPicture icon={slide.picture.icon} />}
        {layout === "section" && <span className="hb-story-section" aria-hidden="true">{String(section).padStart(2, "0")}</span>}
        {layout === "title" && slide.picture?.kind !== "icon" && <span className="hb-story-words-rule" aria-hidden="true" />}
        <h3 className="hb-story-title">{slide.title}</h3>
        {words}
        {slide.by && <p className="hb-story-by">{slide.by}</p>}
        {button}
      </div>
    );
  } else if (layout === "points") {
    inside = (
      <>
        <h3 className="hb-story-title">{slide.title}</h3>
        {words}
        <Points points={points} out={out} steps={steps} />
        {button}
      </>
    );
  } else {
    const room = roomOf(stage.height, stage.shape, beside || layout === "compare", slide.children?.length ?? 1, dense);
    const blocks = fittedTo(stage.shape, slide.children ?? []);
    const drawn = draw(blocks);
    inside = (
      <>
        <div className="hb-story-words">
          <h3 className="hb-story-title">{slide.title}</h3>
          {words}
          {slide.points && <Points points={slide.points} out={out} steps={steps} />}
          {beside && button}
        </div>
        {/* A block that plays (a film) learns from SlideOn when its slide arrives and leaves, and from SlideRoom how
            tall it may be. */}
        <div className="hb-story-blocks">
          <SlideOn.Provider value={on}><SlideRoom.Provider value={stage.height > 0 ? room : null}>
            {drawn.map((block, i) => (
              <div key={i} className="hb-story-block" data-kind={blocks[i].type} data-timeline={timelineSet(blocks[i])}
                style={{ "--hb-px": `${pixelOf(blocks[i], unitOf(stage.width, stage.shape), stage.shape, dense)}px` } as CSSProperties}>{block}</div>
            ))}
            {!slide.children && slide.picture && (
              <div className="hb-story-stage" data-kind={slide.picture.kind}><Picture picture={slide.picture} on={on} /></div>
            )}
          </SlideRoom.Provider></SlideOn.Provider>
        </div>
        {!beside && button}
      </>
    );
  }
  return (
    <section className="hb-story-slide" data-on={on} data-layout={layout} data-beside={layout === "visual" && beside} data-dense={dense} data-scrolls={fit === "scrolls"}
      data-arrival={arrival} data-leaving={leaving} aria-hidden={!on} inert={!on} aria-label={`Slide ${index + 1} of ${count}`}>
      <div className="hb-story-body" ref={body}>{inside}</div>
      {layout !== "title" && (
        <div className="hb-story-footer" aria-hidden="true"><span>{deckTitle}</span><span>{index + 1}</span></div>
      )}
    </section>
  );
}

/** A slide's points. On the full screen those that wait are there but unseen, so the slide does not move as they come
 *  and a screen reader reads them all. */
function Points({ points, out, steps }: { points: StoryPoint[]; out: number; steps: boolean }) {
  return (
    <ul className="hb-story-points" data-many={points.length > 4} data-steps={steps}>
      {points.map((point, i) => (
        <li key={i} className="hb-story-point" data-out={i < out} style={place(i)}>
          <span className="hb-story-point-head"><InlineText text={point.head} /></span>
          {point.detail && <span className="hb-story-point-detail"><InlineText text={point.detail} /></span>}
        </li>
      ))}
    </ul>
  );
}

function SlideButton({ button, on }: { button: NonNullable<StorySlide["button"]>; on: boolean }) {
  const { send } = useContext(BlockActions);
  const { chatActions } = useContext(RenderCapabilities);
  let focus = -1;
  if (on) focus = 0;
  return (
    <div className="hb-story-foot">
      <button type="button" className="hb-pill hb-pill-solid" tabIndex={focus} title={chatActions ? button.run : "No chat here."}
        disabled={!chatActions} onClick={chatActions ? () => send(button.run) : undefined}>{button.label}</button>
    </div>
  );
}

function Picture({ picture, on }: { picture: StoryPicture; on: boolean }) {
  if (picture.kind === "bars") return <BarsPicture items={picture.items} unit={picture.unit} highlight={picture.highlight} on={on} />;
  if (picture.kind === "line") return <LinePicture data={picture.data} x={picture.x} unit={picture.unit} highlight={picture.highlight} />;
  if (picture.kind === "flow") return <FlowPicture stops={picture.stops} />;
  if (picture.kind === "photo") return <PhotoPicture image={picture.image} caption={picture.caption} />;
  return null;   // a figure and an icon are drawn by their slide's own layout
}

/** A number that counts up to its figure each time its slide comes on. It waits at nothing before that, and keeps the
 *  figure as its slide leaves. With less motion asked for, it shows the figure at once. Screen readers are told the figure, not the counting. */
function Counting({ to, unit, on, lasts = 900 }: { to: number; unit?: string; on: boolean; lasts?: number }) {
  const [counted, setCounted] = useState(0);
  const still = lessMotion();
  useLayoutEffect(() => {
    if (!on || still) return;
    setCounted(0);   // before the slide is painted, so a slide that comes back never flashes its old figure
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const elapsed = now - began;
      setCounted(countAt(to, elapsed, lasts));
      if (elapsed < lasts) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setCounted(to);
    };
  }, [on, to, lasts, still]);
  let shown = counted;
  if (still) shown = to;
  return (
    <span className="hb-story-count-up" role="img" aria-label={formatWithUnit(to, unit)}>
      <span aria-hidden="true">{formatWithUnit(shown, unit)}</span>
    </span>
  );
}

/** Bars growing from the left, one after another, each with its value counting up. A marked bar takes the accent
 *  and the others go quiet; with none marked they all take it. */
function BarsPicture({ items, unit, highlight, on }: { items: StoryBar[]; unit?: string; highlight?: number; on: boolean }) {
  const largest = Math.max(...items.map((bar) => bar.value));
  const stacked = barsStacked(items.length);
  let className = "hb-story-bars hb-story-bars-tight";
  if (stacked) className = "hb-story-bars";
  // Every row keeps the same room for its value (the longest one's), so the bars all start and end in line.
  const longest = Math.max(...items.map((bar) => formatWithUnit(bar.value, unit).length));
  const style = { "--hb-story-value-ch": longest } as CSSProperties;
  return (
    <div className={className} style={style}>
      {items.map((bar, i) => {
        const quiet = highlight !== undefined && highlight !== i;
        return (
          <div key={i} className={quiet ? "hb-story-bar-row hb-story-bar-quiet" : "hb-story-bar-row"} style={place(i)}>
            <span className="hb-story-bar-label">{bar.label}</span>
            <span className="hb-story-bar-value"><Counting to={bar.value} unit={unit} on={on} lasts={900 + i * 150} /></span>
            <span className="hb-story-bar-room">
              <span className="hb-story-bar" style={{ width: `${barShare(bar.value, largest) * 100}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** A line that draws itself from left to right. Its last value is written at its end; a marked point gets a dot that
 *  lands as the line reaches it, with its value beside it and its label under the axis. */
function LinePicture({ data, x, unit, highlight }: { data: number[]; x?: string[]; unit?: string; highlight?: number }) {
  const box = LINE_BOX;
  const points = linePoints(data);
  const path = points.map((point, i) => `${i === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("");
  const last = points.length - 1;
  const area = `${path}L${points[last].x.toFixed(1)} ${box.bottom}L${points[0].x.toFixed(1)} ${box.bottom}Z`;
  const reached = alongLine(points);
  const end = points[last];
  const endLabel = labelBeside(end);
  const markedPoint = highlight === undefined ? undefined : points[highlight];
  const markedLabel = markedPoint ? labelBeside(markedPoint) : undefined;
  // The mark lands when the line gets to it; the end's value when the line is done.
  const landsAt = (index: number) => ({ animationDelay: `${DRAW_AFTER_MS + reached[index] * DRAW_MS}ms` });
  // Under the axis: the first and last labels, and the marked one when it is neither.
  const markedBetween = highlight !== undefined && highlight !== 0 && highlight !== last;
  const summary = `A line from ${formatWithUnit(data[0], unit)} to ${formatWithUnit(data[last], unit)}.`;
  return (
    <svg className="hb-story-line" viewBox={`0 0 ${box.width} ${box.height}`} role="img" aria-label={summary}>
      <path className="hb-story-line-area" d={area} />
      <line className="hb-story-line-axis" x1={box.left} y1={box.bottom} x2={box.right} y2={box.bottom} />
      {/* a path, not a polyline: every browser takes pathLength on a path, which is what lets it draw itself */}
      <path className="hb-story-line-path" pathLength={1} d={path} />
      {endValueShows(points, highlight) && (
        <g className="hb-story-line-landing" style={landsAt(last)}>
          <circle className="hb-story-line-end" cx={end.x} cy={end.y} r="3.5" />
          <text className="hb-story-line-value" x={endLabel.x} y={endLabel.y} textAnchor={endLabel.anchor}>{formatWithUnit(data[last], unit)}</text>
        </g>
      )}
      {markedPoint && markedLabel && highlight !== undefined && (
        <g className="hb-story-line-landing" style={landsAt(highlight)}>
          <line className="hb-story-line-drop" x1={markedPoint.x} y1={markedPoint.y} x2={markedPoint.x} y2={box.bottom} />
          <circle className="hb-story-line-mark" cx={markedPoint.x} cy={markedPoint.y} r="5" />
          <text className="hb-story-line-value hb-story-line-value-marked" x={markedLabel.x} y={markedLabel.y} textAnchor={markedLabel.anchor}>
            {formatWithUnit(data[highlight], unit)}
          </text>
          {x && markedBetween && <text className="hb-story-line-tick hb-story-line-tick-marked" x={markedPoint.x} y={box.bottom + 18} textAnchor="middle">{x[highlight]}</text>}
        </g>
      )}
      {x && <text className="hb-story-line-tick" x={box.left} y={box.bottom + 18} textAnchor="start">{x[0]}</text>}
      {x && <text className="hb-story-line-tick" x={box.right} y={box.bottom + 18} textAnchor="end">{x[last]}</text>}
    </svg>
  );
}

/** Stops in a row, joined by a line, lighting one after another as a dot travels along them. A stop shows its icon,
 *  or its number in the order when it has none. */
function FlowPicture({ stops }: { stops: StoryStop[] }) {
  const style = { "--hb-story-n": stops.length } as CSSProperties;
  return (
    <div className="hb-story-flow" style={style} role="img" aria-label={stops.map((stop) => stop.label).join(", then ")}>
      <span className="hb-story-flow-rail" aria-hidden="true" />
      <span className="hb-story-flow-dot" aria-hidden="true" />
      {stops.map((stop, i) => (
        <div key={i} className="hb-story-stop" style={place(i)} aria-hidden="true">
          <span className="hb-story-node">{stop.icon ? <Icon name={stop.icon} size={18} stroke={1.8} /> : i + 1}</span>
          <span className="hb-story-stop-label">{stop.label}</span>
        </div>
      ))}
    </div>
  );
}

/** A photo filling the stage, drifting closer very slowly, its caption in a corner. Where photos are off, or this
 *  one does not load, the stage says so in words instead. */
function PhotoPicture({ image, caption }: { image: string; caption?: string }) {
  const remoteImages = useRemoteImages();
  const [failed, setFailed] = useState(false);
  if (!remoteImages || failed) {
    return (
      <div className="hb-story-nophoto" role="note">
        <Icon name="photo" size={22} stroke={1.6} />
        <span>{caption ?? (remoteImages ? "Photo unavailable" : "Photos hidden")}</span>
      </div>
    );
  }
  return (
    <figure className="hb-story-photo">
      <img src={image} alt={caption ?? ""} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** A line icon above a slide's words, drawing itself. */
function IconPicture({ icon }: { icon: NonNullable<StoryStop["icon"]> }) {
  return (
    <div className="hb-story-icon" aria-hidden="true">
      <Icon name={icon} size={64} stroke={1.1} />
    </div>
  );
}
