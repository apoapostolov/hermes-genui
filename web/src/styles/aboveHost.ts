// Gives every rule of the plugin more weight than the host's own rules for a reply. Hermes Desktop styles whatever a
// reply holds (headings, lists, tables, links), and its rules name so many classes that they beat a block's:
//   :root[data-shell=portal] :is([data-slot=…], …) .aui-md :where(h3, h4) { font-size: 1em }
// made a slide's title as small as the chat. `:not(#hb-host)` is true for every element and weighs as much as an id.
// Every rule gets the same, so among themselves the blocks' rules rank exactly as they are written.
const WEIGHT = ":not(#hb-host)";

/** At-rules whose blocks hold rules like the sheet itself; what is in any other (@keyframes) has no selectors. */
const HOLDS_RULES = /^@(media|supports|container|layer)\b/;

/** The stylesheet with the weight on each selector; comments go.
 *  ".a, h3.b > .c { color: red }" → ":not(#hb-host).a,h3:not(#hb-host).b > .c{ color: red }" */
export function aboveHost(css: string): string {
  return rules(withoutComments(css));
}

function rules(css: string): string {
  let out = "";
  let from = 0;
  while (from < css.length) {
    const open = find(css, from, "{;");
    if (open === -1) return out + css.slice(from);
    const before = css.slice(from, open).trim();
    if (css[open] === ";") {   // @import and its like
      out += `${before};`;
      from = open + 1;
      continue;
    }
    const close = endOfBlock(css, open);
    const inside = css.slice(open + 1, close);
    if (HOLDS_RULES.test(before)) out += `${before}{${rules(inside)}}\n`;
    else if (before.startsWith("@")) out += `${before}{${inside}}\n`;
    else out += `${selectors(before).map(weigh).join(",")}{${inside}}\n`;
    from = close + 1;
  }
  return out;
}

/** "h3.a > .b" → "h3:not(#hb-host).a > .b": the name of an element has to stay first. */
function weigh(selector: string): string {
  const name = /^(\*|[a-z][\w-]*)?/i.exec(selector)![0];
  return name + WEIGHT + selector.slice(name.length);
}

/** ".a, :is(.b, .c) p" → [".a", ":is(.b, .c) p"] */
function selectors(list: string): string[] {
  const found: string[] = [];
  let from = 0;
  for (let comma = find(list, 0, ","); comma !== -1; comma = find(list, from, ",")) {
    found.push(list.slice(from, comma).trim());
    from = comma + 1;
  }
  return [...found, list.slice(from).trim()];
}

/** Where the next of `marks` stands, outside quotes and brackets; -1 when there is none. */
function find(css: string, from: number, marks: string): number {
  let depth = 0;
  for (let i = from; i < css.length; i += 1) {
    const c = css[i];
    if (c === "\\") i += 1;
    else if (c === '"' || c === "'") i = endOfQuote(css, i);
    else if (depth === 0 && marks.includes(c)) return i;
    else if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
  }
  return -1;
}

function endOfBlock(css: string, open: number): number {
  let depth = 0;
  for (let i = find(css, open, "{}"); i !== -1; i = find(css, i + 1, "{}")) {
    depth += css[i] === "{" ? 1 : -1;
    if (depth === 0) return i;
  }
  return css.length;
}

function endOfQuote(css: string, open: number): number {
  for (let i = open + 1; i < css.length; i += 1) {
    if (css[i] === "\\") i += 1;
    else if (css[i] === css[open]) return i;
  }
  return css.length;
}

/** A quoted text is matched first, so that "/*" in one starts no comment. */
function withoutComments(css: string): string {
  return css.replace(/("(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*')|\/\*[^]*?\*\//g, (_, quoted) => quoted ?? " ");
}
