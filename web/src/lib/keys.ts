// Keys a block shares with what is drawn inside it.

/** Whether what has the focus uses the arrow keys itself, so a story or a note must leave them alone: a field to type in,
 *  a slider, a list to pick from.
 *    a calculator's number field on a slide → true (the caret moves, the slide stays)
 *    a video's own player → true (it goes forward and back)
 *    a film's time slider → true;  the row of slides, or a button on a slide → false (the slide changes) */
export function usesArrowKeys(focused: Element): boolean {
  const tag = focused.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "VIDEO") return true;
  return (focused as HTMLElement).isContentEditable === true;
}
