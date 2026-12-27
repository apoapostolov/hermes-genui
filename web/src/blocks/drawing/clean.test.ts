// The cleaning is the second lock (the first is showing the drawing as an image). Each thing that could run code or
// reach outside is tried here and must be gone from what comes out.
import { describe, expect, it } from "vitest";
import { asImage, cleanCss, cleanSvg, INK, inked, named, reachesOut, sizeOf } from "./clean";

const svg = (inside: string, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"${attrs}>${inside}</svg>`;
const cleaned = (inside: string, attrs = "") => cleanSvg(svg(inside, attrs))!.svg;

describe("cleanSvg", () => {
  it("keeps a plain drawing, with its shape, the picture's own colour and a font", () => {
    const out = cleanSvg(svg('<circle cx="80" cy="100" r="36" fill="#f5b301"/><text x="80" y="160" fill="currentColor">Sun</text>'))!;
    expect(out.width).toBe(400);
    expect(out.height).toBe(200);
    expect(out.svg).toContain('<circle cx="80" cy="100" r="36" fill="#f5b301"/>');
    expect(out.svg).toContain(">Sun</text>");
    expect(out.svg).toContain(`color="${INK}"`);
    expect(out.svg).toContain('font-family="system-ui');
  });

  it("names the drawing as SVG when the model left the namespace out, so a browser shows it", () => {
    const out = cleanSvg('<svg viewBox="0 0 10 10"><circle r="4"/></svg>')!;
    expect(out.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(out.svg).toContain('<circle r="4"/>');
    expect(out.svg).not.toContain('xmlns=""');
    expect(named("<b>hi</b>")).toBe("<b>hi</b>");
    // A ">" inside a label does not confuse it.
    expect(cleanSvg('<svg aria-label="a > b" viewBox="0 0 10 10"><circle r="4"/></svg>')!.svg).toContain("<circle");
    // A drawing that names the namespace itself, in either way, is read as it is.
    const labelled = cleanSvg('<svg aria-label="a > b" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>')!;
    expect(labelled.svg.match(/xmlns="http:\/\/www.w3.org\/2000\/svg"/g)?.length).toBe(1);
    const prefixed = cleanSvg('<svg:svg xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><svg:circle r="4"/></svg:svg>');
    expect(prefixed).not.toBeNull();
    expect(prefixed!.svg).toContain("circle");
  });

  it("counts its length in characters, as the checker does", () => {
    expect(cleanSvg(svg(`<text>${"😀".repeat(15000)}</text>`))).not.toBeNull();
  });

  it("keeps what makes it move, and what points inside the drawing", () => {
    const out = cleaned(
      '<defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>' +
      '<rect width="10" height="10" fill="url(#g)"><animate attributeName="x" values="0;50;0" dur="4s" repeatCount="indefinite"/></rect>' +
      '<use href="#g"/><style>@keyframes spin { to { transform: rotate(360deg) } } .a { animation: spin 8s linear infinite }</style>');
    expect(out).toContain('fill="url(#g)"');
    expect(out).toContain("<animate ");
    expect(out).toContain('href="#g"');
    expect(out).toContain("@keyframes spin");
  });

  it.each([
    ["a script", "<script>alert(1)</script>", "script"],
    ["a script in capitals", "<SCRIPT>alert(1)</SCRIPT>", "alert"],
    ["html inside the drawing", '<foreignObject><iframe src="https://x.example"/></foreignObject>', "foreignObject"],
    ["an outside image", '<image href="https://x.example/track.png" width="1" height="1"/>', "x.example"],
    ["an inline image", '<image href="data:image/png;base64,AAAA"/>', "image"],
    ["a handler", '<circle r="4" onclick="alert(1)" onmouseover="x()"/>', "alert"],
    ["a javascript link", '<a href="javascript:alert(1)"><circle r="4"/></a>', "javascript"],
    ["an outside link", '<a href="https://x.example/"><circle r="4"/></a>', "x.example"],
    ["an outside use", '<use href="https://x.example/a.svg#b"/>', "x.example"],
    ["an old-style outside use", '<use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="https://x.example/a.svg#b"/>', "x.example"],
    ["an outside fill", '<rect fill="url(https://x.example/a.svg#b)" width="4" height="4"/>', "x.example"],
    ["an outside url in a style attribute", '<rect style="fill: url(\'https://x.example/a\')" width="4" height="4"/>', "x.example"],
    ["an import", "<style>@import url(https://x.example/a.css); .a { fill: red }</style>", "x.example"],
    ["an outside font", "<style>@font-face { font-family: x; src: url(https://x.example/f.woff2) }</style>", "x.example"],
    ["an animated link", '<a><set attributeName="href" to="javascript:alert(1)"/><circle r="4"/></a>', "javascript"],
  ])("takes out %s", (_what, inside, gone) => {
    const out = cleaned(inside);
    expect(out.toLowerCase()).not.toContain(gone.toLowerCase());
  });

  it("takes a handler off the root, and its own width and height", () => {
    const out = cleaned('<circle r="4"/>', ' onload="alert(1)" width="900" height="50"');
    expect(out).not.toContain("onload");
    expect(out).not.toContain('width="900"');
    expect(out).toContain('<circle r="4"/>');
  });

  it("turns away what is not one well-formed svg with a viewBox", () => {
    expect(cleanSvg("<div>hi</div>")).toBeNull();
    expect(cleanSvg('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>')).toBeNull();
    expect(cleanSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle></svg>')).toBeNull();
    expect(cleanSvg(svg("<circle/>".repeat(3000)))).toBeNull();
    expect(cleanSvg(undefined as unknown as string)).toBeNull();
  });

  it("stills a drawing for a reader who asked for less motion", () => {
    const moving = svg('<circle r="4"><animate attributeName="r" values="3;4" dur="2s"/><animateTransform attributeName="transform" type="rotate" to="360"/></circle><set attributeName="x" to="4"/>');
    const out = cleanSvg(moving, true)!.svg;
    expect(out).not.toContain("<animate");
    expect(out).not.toContain("<set");
    expect(out).toContain("animation: none !important");
    expect(out).toContain("<circle");
    // Cleaning what was already cleaned (as the drawing does to still it) works, and keeps one colour and one font.
    const twice = cleanSvg(cleanSvg(moving)!.svg, true)!.svg;
    expect(twice.match(/ color="/g)?.length).toBe(1);
    expect(twice.match(/font-family="/g)?.length).toBe(1);
    // One written close to the limit is over it once cleaned; it is stilled all the same.
    const long = svg(`<circle r="4"><animate attributeName="r" values="3;4" dur="2s"/></circle><text>${"a".repeat(19800)}</text>`);
    const once = cleanSvg(long)!.svg;
    expect(once.length).toBeGreaterThan(20000);
    expect(cleanSvg(once, true)!.svg).not.toContain("<animate");
  });
});

describe("the pieces", () => {
  it("knows what reaches outside", () => {
    expect(reachesOut("url(#grad)")).toBe(false);
    expect(reachesOut("#f5b301")).toBe(false);
    expect(reachesOut("url(https://x.example/a.png)")).toBe(true);
    expect(reachesOut("url( 'data:image/png;base64,AA' )")).toBe(true);
    expect(reachesOut("JavaScript :alert(1)")).toBe(true);
  });
  it("cleans a style sheet", () => {
    expect(cleanCss("@import 'a.css'; .a { fill: url(https://x/a) } .b { fill: url(#g) }")).toBe(" .a { fill: none } .b { fill: url(#g) }");
  });
  it("reads a viewBox's size", () => {
    expect(sizeOf("0 0 400 240")).toEqual({ width: 400, height: 240 });
    expect(sizeOf("0,0,400,240")).toEqual({ width: 400, height: 240 });
    expect(sizeOf("0 0 400")).toBeNull();
    expect(sizeOf("0 0 0 10")).toBeNull();
    expect(sizeOf(null)).toBeNull();
  });
  it("puts the page's text colour in, and only a plain colour", () => {
    expect(inked(`<svg color="${INK}">`, "rgb(20, 20, 20)")).toBe('<svg color="rgb(20, 20, 20)">');
    expect(inked(`<svg color="${INK}">`, 'red" onload="x()')).toBe(`<svg color="${INK}">`);
    expect(inked(`<svg color="${INK}">`, "")).toBe(`<svg color="${INK}">`);
    expect(inked(`<svg data-color="${INK}" color="${INK}">`, "red")).toBe(`<svg data-color="${INK}" color="red">`);
  });
  it("makes an address an img can show", () => {
    expect(asImage('<svg a="1"/>')).toBe("data:image/svg+xml;charset=utf-8,%3Csvg%20a%3D%221%22%2F%3E");
  });
});
