// The keys while a site's player is on a slide that is presented. A click in the player (play, the sound) puts the
// focus inside it, and from then on every key goes to the site: the page hears none of them.

/** Calls `takeBack` (it moves the focus back to the page) when a click has put the focus into `frame`. Gives back what
 *  ends the watching. */
export function keepKeys(frame: HTMLIFrameElement, takeBack: () => void): () => void {
  let tabbed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pressed = (event: KeyboardEvent) => { tabbed = event.key === "Tab"; };
  const pointed = () => { tabbed = false; };
  // The page loses the focus to the frame: only the window hears of it, and only a moment later is it known to whom.
  const left = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (document.activeElement === frame && !tabbed && document.fullscreenElement !== frame) takeBack();
    });
  };
  // On the whole screen the player's own keys (space to pause) are the ones that make sense.
  const filled = () => {
    if (document.fullscreenElement === frame) frame.focus();
    else left();
  };
  window.addEventListener("keydown", pressed, true);
  window.addEventListener("pointermove", pointed, true);
  window.addEventListener("blur", left);
  document.addEventListener("fullscreenchange", filled);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("keydown", pressed, true);
    window.removeEventListener("pointermove", pointed, true);
    window.removeEventListener("blur", left);
    document.removeEventListener("fullscreenchange", filled);
  };
}
