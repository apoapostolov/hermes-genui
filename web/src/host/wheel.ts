// A swipe that starts over a strip that scrolls sideways (photos, Up next, a calendar's events, a tab bar, a wide
// table) keeps scrolling the chat. Chromium hands a whole trackpad swipe to the first box that can take its first
// move; a swipe is rarely perfectly straight, so a slight sideways drift gave the swipe to the strip, which cannot
// go down, and the chat stood still for as long as the pointer was over the card. A swipe that is mostly downward
// is now passed on to the box that scrolls the page; a mostly sideways one still moves the strip, and a box that
// scrolls down on its own (a long table) still takes its own swipes first. A swipe inside a layer over the page (a
// details sheet, an expanded board) is never passed out of it: what is behind a layer does not move.
//   over a photo strip, deltaY 40, deltaX 6 → the chat scrolls 40px;  deltaY 3, deltaX 30 → the strip scrolls
//   over a wide table in a details sheet, deltaY 40 → nothing is passed on

// Pixels per line and per page for the rare wheel that does not count in pixels.
const LINE = 16;
const PAGE = 600;

// A wheel already passed on by an inner board is not passed on again by the board around it.
const passed = new WeakSet<Event>();

function scrollsOn(style: string): boolean {
  return style === "auto" || style === "scroll" || style === "overlay";
}

/** Whether `el` can move by `dy` downward (positive) or upward (negative) on its own. */
function canScrollY(el: Element, dy: number): boolean {
  if (!scrollsOn(getComputedStyle(el).overflowY) || el.scrollHeight <= el.clientHeight + 1) return false;
  return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
}

function scrollsX(el: Element): boolean {
  return scrollsOn(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1;
}

/**
 * Passes a mostly-downward (or upward) wheel over a sideways strip inside `root` to the first box above the strip
 * that can scroll that way. Leaves every other wheel to the browser.
 */
export function passVerticalWheel(event: WheelEvent, root: Element): void {
  if (event.defaultPrevented || event.ctrlKey || passed.has(event)) return;
  const unit = event.deltaMode === 1 ? LINE : event.deltaMode === 2 ? PAGE : 1;
  const dy = event.deltaY * unit;
  if (!dy || Math.abs(dy) <= Math.abs(event.deltaX * unit)) return;
  let strip: Element | null = null;
  for (let el = event.target as Element | null; el && el !== root; el = el.parentElement) {
    if (canScrollY(el, dy)) return;            // a box inside the card scrolls this way: it is the browser's to move
    if (!strip && scrollsX(el)) strip = el;
  }
  if (!strip) return;
  for (let el = strip.parentElement; el; el = el.parentElement) {
    if (canScrollY(el, dy)) {
      passed.add(event);
      event.preventDefault();
      el.scrollTop += dy;
      return;
    }
    if (getComputedStyle(el).position === "fixed") return;  // a layer over the page: the search ends at its edge
  }
}

/** Listens for wheels inside `root` (a board) and passes the downward ones on. Answers a function that stops. */
export function installWheelPassthrough(root: Element): () => void {
  const onWheel = (event: Event) => passVerticalWheel(event as WheelEvent, root);
  // Not passive: a passed-on wheel must stop the strip from taking it.
  root.addEventListener("wheel", onWheel, { passive: false });
  return () => root.removeEventListener("wheel", onWheel);
}
