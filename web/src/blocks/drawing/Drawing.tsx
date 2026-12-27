// A drawing: the model's own SVG, shown as an image. As an image it can do nothing but be looked at: a browser runs
// no script in it and loads nothing for it, and it cannot draw outside its own box. Its lines and words written in
// `currentColor` take the page's text colour, so one drawing reads in light and in dark. Where a page allows no such
// image, the caption stands with a plain note.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { lessMotion } from "../../lib/motion";
import { asImage, cleanSvg, inked } from "./clean";
import type { DrawingBlock } from "./read";

export function Drawing({ title, caption, svg, ratio }: DrawingBlock) {
  const box = useRef<HTMLElement | null>(null);
  const [ink, setInk] = useState("");
  const [failed, setFailed] = useState(false);

  // The page's text colour, read where the drawing sits, and read again when the reader's light or dark changes. A
  // colour that changes round the drawing alone (a slide's theme, a dark slide before a light one) is told by the
  // drawing's own `transition: color` coming to its end (drawing.css).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setInk(getComputedStyle(el).color);
    read();
    if (typeof window.matchMedia !== "function") return;
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", read);
    return () => scheme.removeEventListener("change", read);
  }, []);

  const source = useMemo(() => {
    let shown = svg;
    // A reader who asked for less motion gets the drawing still.
    if (lessMotion()) shown = cleanSvg(svg, true)?.svg ?? svg;
    return asImage(inked(shown, ink));
  }, [svg, ink]);

  const said = caption ?? title ?? "Drawing";
  return (
    <figure className="hb-drawing" ref={box}
      onTransitionEnd={(event) => {
        if (event.propertyName === "color" && event.target === event.currentTarget) setInk(getComputedStyle(event.currentTarget).color);
      }}>
      {title && <div className="hb-card-title">{title}</div>}
      {!failed && (
        <img className="hb-drawing-picture" src={source} alt={said} style={{ aspectRatio: String(ratio) }} draggable={false}
          onError={() => setFailed(true)} />
      )}
      {failed && <p className="hb-drawing-missing">This drawing can't be shown on this page.</p>}
      {caption && <figcaption className="hb-drawing-caption">{caption}</figcaption>}
    </figure>
  );
}
