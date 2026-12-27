// Whether a site's player has loaded. The page can't look into it, and a browser says "loaded" of its own error page
// too, so the player is listened for: Vimeo's speaks as it starts, YouTube's once it is asked.

/** A player that has said nothing for this long has most likely not loaded. */
const QUIET_MS = 10_000;
const ASK_EVERY_MS = 500;
const ASK_YOUTUBE = JSON.stringify({ event: "listening", id: 1, channel: "widget" });

/** Calls `tell(true)` when the player in `frame` has said nothing for QUIET_MS, and `tell(false)` once it speaks (a slow
 *  one, after all). Gives back what ends the listening. */
export function listenFor(frame: HTMLIFrameElement, tell: (quiet: boolean) => void): () => void {
  // "*": the frame may hold a browser's error page, which has no address, and the question gives nothing away.
  const asking = setInterval(() => frame.contentWindow?.postMessage(ASK_YOUTUBE, "*"), ASK_EVERY_MS);
  const waiting = setTimeout(() => tell(true), QUIET_MS);
  function end() {
    clearInterval(asking);
    clearTimeout(waiting);
    window.removeEventListener("message", hear);
  }
  function hear(event: MessageEvent) {
    if (event.source === null || event.source !== frame.contentWindow) return;
    end();
    tell(false);
  }
  window.addEventListener("message", hear);
  return end;
}
