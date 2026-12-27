// The words of a note: prose a model wrote, which may carry **bold** and *italic*. (Other blocks take **bold** only,
// lib/InlineText; a note is running text, where a model also leans on a word with single stars.)
import type { ReactNode } from "react";

// **bold**, or *italic*: a single star that starts a word and one that ends a word, on one line.
const MARKED = /\*\*(.+?)\*\*|(?<![*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![*\w])/g;

/**
 * A paragraph with **bold** drawn bold and *italic* drawn italic; everything else stays as written.
 *   "interest on the sum *and* on last year's **interest**" → [..., <em>and</em>, ..., <strong>interest</strong>]
 *   "2 * 3 * 4" → as written (a star with a space after it starts nothing);  "5*3*2" → as written
 */
export function Prose({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(MARKED)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const bold = match[1];
    if (bold !== undefined) parts.push(<strong key={match.index}>{bold}</strong>);
    else parts.push(<em key={match.index}>{match[2]}</em>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
