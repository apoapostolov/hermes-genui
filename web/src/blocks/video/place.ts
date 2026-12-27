// What a video asks of where it stands. (Whether its slide is the one shown is SlideOn, blocks/story/onSlide.ts.)
import { createContext } from "react";

/** The page a note shows, so a video on it stops when the page is turned;  null: not in a note. */
export const BookPage = createContext<number | null>(null);

/** Told by a video as it starts, so a story that moves on by itself waits for its reader;  null: nothing to tell. */
export const VideoStarts = createContext<(() => void) | null>(null);
