// Making a model's SVG safe to show. The drawing is shown as an IMAGE (Drawing.tsx), and for an image a browser runs
// no script and loads nothing from outside, whatever the file holds. This cleaning is the second lock on the same
// door: what must not be there is taken out before the browser ever sees it.

/** The longest drawing taken, in characters (blocks/drawing.py SVG_MAX). */
const SVG_MAX = 20000;
/** Elements that are never kept: code, HTML inside the drawing, and anything fetched from outside. */
const NEVER = new Set(["script", "foreignobject", "image", "iframe", "embed", "object", "audio", "video", "link", "meta"]);
/** The elements that make a drawing move; taken out for a reader who asked for less motion. */
const MOVERS = new Set(["animate", "animatetransform", "animatemotion", "set"]);
/** What the picture's own colour is written as until it is known (Drawing.tsx puts the page's text colour there). */
export const INK = "hb-ink";
const SVG_SPACE = "http://www.w3.org/2000/svg";

/** Whether a value reaches outside the drawing: a url(...) that is not url(#id), or a javascript: link.
 *    "url(#grad)" → false;  "url(https://x.example/a.png)" → true;  "javascript:alert(1)" → true;  "#f5b301" → false */
export function reachesOut(value: string): boolean {
  if (/javascript\s*:/i.test(value)) return true;
  return /url\(\s*['"]?\s*(?!#)/i.test(value);
}

/** A style sheet with every reach outside taken out: @import rules go, and a url(...) that is not url(#id) becomes
 *  `none`.   "@import 'a.css'; .a { fill: url(https://x/a) } .b { fill: url(#g) }" → " .a { fill: none } .b { fill: url(#g) }" */
export function cleanCss(css: string): string {
  return css.replace(/@import[^;]*;?/gi, "").replace(/url\(\s*['"]?\s*(?!#)[^)]*\)/gi, "none");
}

/** A viewBox's width and height: "0 0 400 240" → {width: 400, height: 240};  "0 0 400" → null;  "0 0 0 10" → null */
export function sizeOf(viewBox: string | null): { width: number; height: number } | null {
  const parts = (viewBox ?? "").trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const [, , width, height] = parts;
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

/** The drawing with SVG's namespace written on its root, for one that left it out (cleanSvg asks only then).
 *    '<svg viewBox="0 0 10 10">...' → '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">...'
 *    '<b>hi</b>' → as it is (no <svg to write it on) */
export function named(text: string): string {
  const at = text.search(/<svg[\s>/]/i);
  if (at < 0) return text;
  const after = at + "<svg".length;
  return `${text.slice(0, after)} xmlns="${SVG_SPACE}"${text.slice(after)}`;
}

/** Takes from one element every attribute that could run code or reach outside: on... handlers, a link that does
 *  not point inside the drawing (href="#id" stays), and any value that reaches out. */
function scrub(el: Element) {
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const isLink = name === "href" || name.endsWith(":href");
    const outsideLink = isLink && !attr.value.trim().startsWith("#");
    if (name.startsWith("on") || outsideLink || reachesOut(attr.value)) el.removeAttribute(attr.name);
  }
}

/**
 * A model's SVG → the same drawing made safe, with its shape; null when it is not one well-formed <svg> with a
 * viewBox, or is too long.
 *   '<svg viewBox="0 0 10 5" onload="x()"><script>x()</script><circle r="4" fill="url(https://x/a)"/></svg>'
 *   → {svg: '<svg xmlns=... viewBox="0 0 10 5" color="hb-ink" ...><circle r="4"/></svg>', width: 10, height: 5}
 * Taken out: scripts, <foreignObject>, <image> and other outside content; on... handlers; links and url(...) that
 * point outside (inside a <style> too). The root loses its own width and height, so the picture fills the room it is
 * given, and gets `color` = INK and a plain font for words that name none. `still` also takes out everything that
 * moves, for a reader who asked for less motion.
 */
export function cleanSvg(text: string, still = false): { svg: string; width: number; height: number } | null {
  if (typeof text !== "string" || typeof DOMParser === "undefined") return null;
  // Counted in characters, as blocks/drawing.py counts them (an emoji is one). `still` is asked of a drawing already
  // cleaned, which the cleaning made a little longer than the model wrote it.
  if (!still && Array.from(text).length > SVG_MAX) return null;
  // Read as written; a drawing whose root names no namespace is read again with SVG's added (a browser shows
  // nothing for it otherwise). One that names it in its own way (<svg:svg xmlns:svg=...>) is left as it is.
  let doc = new DOMParser().parseFromString(text.trim(), "image/svg+xml");
  if (doc.documentElement?.namespaceURI !== SVG_SPACE) doc = new DOMParser().parseFromString(named(text.trim()), "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
  const size = sizeOf(root.getAttribute("viewBox"));
  if (!size) return null;
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const name = el.localName.toLowerCase();
    if (NEVER.has(name) || (still && MOVERS.has(name))) {
      el.remove();
      continue;
    }
    scrub(el);
    if (name === "style") el.textContent = cleanCss(el.textContent ?? "");
  }
  scrub(root);
  root.removeAttribute("width");
  root.removeAttribute("height");
  root.setAttribute("color", INK);
  if (!root.getAttribute("font-family")) root.setAttribute("font-family", "system-ui, -apple-system, sans-serif");
  if (still) {
    const stop = doc.createElementNS(SVG_SPACE, "style");
    stop.textContent = "* { animation: none !important; transition: none !important; }";
    root.appendChild(stop);
  }
  return { svg: new XMLSerializer().serializeToString(root), ...size };
}

/** The cleaned drawing with the page's text colour in place of INK, so `currentColor` in it is that colour. A colour
 *  that is not a plain colour value leaves the drawing as it is.
 *    ('<svg color="hb-ink">', "rgb(20, 20, 20)") → '<svg color="rgb(20, 20, 20)">' */
export function inked(svg: string, colour: string): string {
  if (!/^[a-z0-9#(),.%\s/-]+$/i.test(colour)) return svg;
  // With the space before it, so only the root's own `color` is meant (never a `data-color` or `stop-color`).
  return svg.replace(` color="${INK}"`, ` color="${colour}"`);
}

/** The drawing as an address an <img> can show: 'data:image/svg+xml;charset=utf-8,%3Csvg...' */
export function asImage(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
