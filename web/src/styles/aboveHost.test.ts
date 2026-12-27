/// <reference types="vite/client" />
// Every rule of the plugin outweighs the host's rules for a reply, and keeps its place among the plugin's own.
import { describe, expect, it } from "vitest";
import { aboveHost } from "./aboveHost";

// Every stylesheet the plugin ships, as text (vitest reads "?raw" imports as text).
const SHEETS = import.meta.glob("../**/*.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const W = ":not(#hb-host)";
const flat = (text: string) => text.replace(/\s*\n\s*/g, "");

describe("aboveHost", () => {
  it("puts the weight on every selector of a list, after the name of an element", () => {
    expect(flat(aboveHost(".a, h3.b > .c, *::before { color: red }")))
      .toBe(`${W}.a,h3${W}.b > .c,*${W}::before{ color: red }`);
  });

  it("does not split a selector at a comma in brackets or quotes", () => {
    expect(flat(aboveHost(`:is(.a, .b) p, [title="x, {y}"] { margin: 0 }`)))
      .toBe(`${W}:is(.a, .b) p,${W}[title="x, {y}"]{ margin: 0 }`);
  });

  it("goes into @media, @container and @supports, and leaves @keyframes alone", () => {
    expect(flat(aboveHost("@media (width > 1px) { .a { b: c } @supports (d: e) { .f { g: h } } }")))
      .toBe(`@media (width > 1px){${W}.a{ b: c }@supports (d: e){${W}.f{ g: h }}}`);
    expect(flat(aboveHost("@keyframes in { from { opacity: 0 } 50% { opacity: 1 } }")))
      .toBe("@keyframes in{ from { opacity: 0 } 50% { opacity: 1 } }");
  });

  it("drops comments, not what looks like one in a quoted text", () => {
    expect(flat(aboveHost(`/* .x { } , */ .a::after { content: "/* } */" }`))).toBe(`${W}.a::after{ content: "/* } */" }`);
  });

  it("reaches every rule of the plugin's stylesheet and changes no declaration", () => {
    const read = (text: string) => {
      const style = document.createElement("style");
      style.textContent = text;
      document.head.append(style);
      const found: { selector: string; body: string }[] = [];
      const walk = (list: CSSRuleList) => {
        for (const rule of Array.from(list) as any[]) {
          if (rule.selectorText !== undefined) found.push({ selector: rule.selectorText, body: rule.style.cssText });
          else if (rule.cssRules && !/^@(-webkit-)?keyframes/.test(rule.cssText)) walk(rule.cssRules);
        }
      };
      walk(style.sheet!.cssRules);
      style.remove();
      return found;
    };
    const css = Object.values(SHEETS).join("\n");
    const before = read(css);
    const after = read(aboveHost(css));
    expect(before.length).toBeGreaterThan(1000);
    expect(after.map((rule) => rule.body)).toEqual(before.map((rule) => rule.body));
    expect(after.filter((rule) => !rule.selector.includes(W)).map((rule) => rule.selector)).toEqual([]);
  });
});
