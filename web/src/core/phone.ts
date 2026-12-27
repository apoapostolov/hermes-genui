// Whether the board is being read on a phone: the window is at most 640px wide. A phone gets what a thumb reaches:
// details rise as a sheet from the bottom of the screen (core/info/InfoSheet.tsx) and option cards sit in a row
// that swipes sideways (blocks/tiles/Tiles.tsx). The window decides, not the board: a narrow board in a wide
// window (a side pane, a column) keeps the inline peek and the wrapping grid it always had.
//   an iPhone, 390px wide → true;  a tablet upright, 768px → false;  a desktop window dragged down to 600px → true
// Where the window cannot be asked (a test page, an old webview without matchMedia) the answer is false, so
// everything draws the way it drew before there was a phone answer.
import { useEffect, useState } from "react";

/** The widest window that counts as a phone, in px. */
export const PHONE_MAX = 640;

const QUERY = `(max-width: ${PHONE_MAX}px)`;

function ask(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(QUERY);
}

/** Whether the window is a phone's right now. */
export function isPhone(): boolean {
  return ask()?.matches === true;
}

/** Whether the window is a phone's, redrawn when that changes (a phone turned on its side, a window dragged). */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(isPhone);
  useEffect(() => {
    const list = ask();
    // (An old webview's list has no addEventListener: it keeps the answer it gave at the first draw.)
    if (!list || typeof list.addEventListener !== "function") return;
    const onChange = () => setPhone(list.matches === true);
    onChange();  // the window may have changed between the first draw and this effect
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);
  return phone;
}
