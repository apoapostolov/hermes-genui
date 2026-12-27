// What a block inside a story's slide can ask. Is my slide the one being shown? A film (blocks/motion) starts when its
// slide arrives and stops when it leaves. How tall may I be? A chart and a film are drawn at a height, and on a slide
// that is a share of the slide. Outside a story there is no slide: null.
import { createContext } from "react";

/** true: the slide this block sits on is the one shown;  false: another slide is;  null: not in a story. */
export const SlideOn = createContext<boolean | null>(null);

/** The height a chart or a film is drawn at on this slide, in px;  null: not in a story, each keeps its own. */
export const SlideRoom = createContext<number | null>(null);
