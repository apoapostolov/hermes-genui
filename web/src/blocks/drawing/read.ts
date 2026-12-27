import { clean, cutAtWord, firstText, str, type Trail } from "../../core/fields";
import { cleanSvg } from "./clean";

/** `svg` is already cleaned (clean.ts); `ratio` is its width over its height. */
export type DrawingBlock = { type: "drawing"; title?: string; caption?: string; svg: string; ratio: number };

/**
 * drawing: a picture the model drew itself as SVG. Read from `svg` (also `code`, `source`), cleaned of anything that
 * could run or reach outside (clean.ts), and kept with its shape.
 *   {type: "drawing", title: "Day and night", svg: '<svg viewBox="0 0 400 200"><circle r="36"/></svg>'}
 *   → {type: "drawing", title: "Day and night", svg: '<svg ... viewBox="0 0 400 200" ...><circle r="36"/></svg>', ratio: 2}
 * Dropped (noted): a drawing that is not one well-formed <svg> with a viewBox, or is longer than 20000 characters.
 */
export function readDrawing(raw: any, here: Trail): DrawingBlock | null {
  const written = firstText([raw.svg, raw.code, raw.source], Infinity);
  if (!written) return here.drop("drawing needs svg");
  const cleaned = cleanSvg(written);
  if (!cleaned) return here.drop("drawing needs one well-formed <svg> with a viewBox, of at most 20000 characters");
  // A caption that runs long is cut at a word (blocks/drawing.py takes it at any length).
  const longCaption = str(raw.caption, 2000);
  let caption: string | undefined;
  if (longCaption) caption = cutAtWord(longCaption, 240);
  return clean({
    type: "drawing" as const, title: str(raw.title, 80), caption,
    svg: cleaned.svg, ratio: cleaned.width / cleaned.height,
  });
}
