// A video: a cover with a play button, and once it is pressed the site's own player (YouTube, Vimeo) or the browser's
// (a file) in its place. Until then no player is loaded; the cover's picture is all that comes from the site. It stops
// when it is no longer looked at: its slide is left, its page is turned, "Stop" is pressed. The cover stays under the
// player, so a page that turns (a copy, notes/turn.ts) and a printed one show the picture.
// Where it can't play (a page that takes nothing from outside, an app that gives YouTube no page to play in) the cover
// leads to the video, or says so. Under a site's player that seems not to load, the line leads there too (listen.ts).
import { useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { RenderCapabilities, useRemoteImages } from "../../core/renderCapabilities";
import { SlideOn } from "../story/onSlide";
import { picturesOf, playerAt, SITE_NAMES, type VideoLink } from "./link";
import { keepKeys } from "./keys";
import { listenFor } from "./listen";
import { BookPage, VideoStarts } from "./place";
import type { VideoBlock } from "./read";

/** YouTube answers for a picture it does not have with a small grey one, this wide in px. */
const NO_PICTURE_WIDTH = 120;
const ALLOWED = "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share";
/** What the site's player may do: run, keep its own storage, open its own page. Not: move the page it stands in. */
const MAY = "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox";

type Desktop = { getEmbedHostOrigin?: () => Promise<string> };

/** How a video plays on this page: "here"; "through" the app's own small page (YouTube in Hermes Desktop, whose page is
 *  a file); "elsewhere" (YouTube in a Desktop too old to have one). */
function waysToPlay(video: VideoLink): "here" | "through" | "elsewhere" {
  if (video.site !== "youtube" || /^https?:$/.test(window.location.protocol)) return "here";
  const desktop = (window as { hermesDesktop?: Desktop }).hermesDesktop;
  return typeof desktop?.getEmbedHostOrigin === "function" ? "through" : "elsewhere";
}

export function Video({ video, title, caption, name, by, poster, ratio, start }: VideoBlock) {
  const { externalResources } = useContext(RenderCapabilities);
  const onSlide = useContext(SlideOn);
  const page = useContext(BookPage);
  const starts = useContext(VideoStarts);
  // The player's address while it plays; "waiting" while the app is asked for it.
  const [player, setPlayer] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // A file has played to its end: a story that plays by itself waits for it no longer. (The sites' players don't say.)
  const [ended, setEnded] = useState(false);
  // The site's player has said nothing since it was put here: it has most likely not loaded.
  const [quiet, setQuiet] = useState(false);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const stop = useRef<HTMLButtonElement | null>(null);
  const figure = useRef<HTMLElement | null>(null);
  // What starts the video, or leads to it: the play button, or the link where it can't play.
  const opener = useRef<HTMLElement | null>(null);
  const hadFocus = useRef(false);
  // Which press the app is answering: an answer that comes after the video was left starts nothing.
  const press = useRef(0);
  const site = SITE_NAMES[video.site];
  const said = title ?? name ?? "Video";
  const ways = waysToPlay(video);

  function end() {
    press.current += 1;
    hadFocus.current = figure.current?.contains(document.activeElement) === true;
    setPlayer(null);
  }
  function fail() {
    end();
    setFailed(true);
  }
  // Its slide was left, its page was turned, or a live update put another video here, which may well load.
  useEffect(() => {
    end();
    setFailed(false);
  }, [onSlide, page, video.page]);

  // The keys go on from the button that stops the video, so an arrow key or a clicker still turns the slide or the page;
  // and once that one is gone, from what is in its place.
  useEffect(() => {
    if (player) stop.current?.focus({ preventScroll: true });
    else if (hadFocus.current) opener.current?.focus({ preventScroll: true });
    hadFocus.current = false;
  }, [player, failed]);

  // While presenting, a click in the site's player must not take the keys along: pressed in there, a clicker's Page Down
  // never reaches the slides. A player that has the whole screen keeps them, and so does one reached with Tab.
  useEffect(() => {
    if (player && frame.current?.closest(".hb-story-show")) return keepKeys(frame.current, () => stop.current?.focus({ preventScroll: true }));
  }, [player]);

  // (The small page of Hermes Desktop passes nothing on from the player in it, so there nothing is heard.)
  useEffect(() => {
    setQuiet(false);
    if (player && ways === "here" && frame.current) return listenFor(frame.current, setQuiet);
  }, [player, ways]);

  function play() {
    starts?.();
    setFailed(false);
    setEnded(false);
    const mine = ++press.current;
    if (ways === "here") {
      setPlayer(playerAt(video, start, { origin: window.location.origin }));
      return;
    }
    const answered = (host?: string) => {
      if (press.current !== mine) return;
      if (host) setPlayer(playerAt(video, start, { host }));
      else fail();
    };
    (window as { hermesDesktop?: Desktop }).hermesDesktop?.getEmbedHostOrigin?.().then(answered, () => answered());
  }

  const cover = <Cover key={`${video.page} ${poster}`} video={video} poster={poster} name={title ? undefined : name} />;
  let stage;
  if (!externalResources) {
    stage = <div className="hb-video-cover" role="note">{cover}<span className="hb-video-note">Videos don't play on this page</span></div>;
  } else if (ways === "elsewhere" || failed) {
    stage = (
      <a className="hb-video-cover" ref={(el) => { opener.current = el; }} href={video.page} target="_blank" rel="noreferrer" aria-label={`Watch ${said} on ${site}`}>
        {cover}<PlaySign /><span className="hb-video-note">{failed && video.site === "file" ? "It didn't load here. Open it" : `Opens on ${site}`}</span>
      </a>
    );
  } else {
    stage = (
      <button type="button" className="hb-video-cover" ref={(el) => { opener.current = el; }} onClick={play} aria-label={`Play ${said}`} aria-hidden={player !== null}
        tabIndex={player === null ? 0 : -1}>{cover}<PlaySign /></button>
    );
  }
  let from = by ? `${site} · ${by}` : site;
  if (video.site === "file") from = new URL(video.page).hostname;
  else if (quiet) from = `Not loading? Open it on ${site}`;
  return (
    <figure className="hb-video" ref={figure} data-playing={player !== null} data-ended={player !== null && ended} style={{ "--hb-video-ratio": ratio } as CSSProperties}>
      {title && <div className="hb-card-title">{title}</div>}
      <div className="hb-video-stage">
        {stage}
        {player && video.site === "file" && (
          <video className="hb-video-player" src={player} title={said} controls autoPlay playsInline onError={fail}
            onPlay={() => setEnded(false)} onEnded={() => setEnded(true)} />
        )}
        {player && video.site !== "file" && (
          <iframe className="hb-video-player" ref={frame} src={player} title={said} allow={ALLOWED} sandbox={MAY} allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin" />
        )}
      </div>
      <figcaption className="hb-video-foot">
        {caption && <span className="hb-video-caption">{caption}</span>}
        <span className="hb-video-from">
          {externalResources ? <a href={video.page} target="_blank" rel="noreferrer">{from} ↗</a> : from}
          {player && <button type="button" className="hb-video-stop" ref={stop} onClick={end}>Stop</button>}
        </span>
      </figcaption>
    </figure>
  );
}

/** The video's picture, the best one that loads; without one, its name on a dark ground. */
function Cover({ video, poster, name }: { video: VideoLink; poster?: string; name?: string }) {
  const remoteImages = useRemoteImages();
  const [tried, setTried] = useState(0);
  const picture = remoteImages ? picturesOf(video, poster)[tried] : undefined;
  if (!picture) return name ? <span className="hb-video-name">{name}</span> : null;
  return (
    <img className="hb-video-picture" src={picture} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false}
      onError={() => setTried(tried + 1)}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth === NO_PICTURE_WIDTH) setTried(tried + 1);
      }} />
  );
}

function PlaySign() {
  return (
    <span className="hb-video-play" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z" /></svg>
    </span>
  );
}
