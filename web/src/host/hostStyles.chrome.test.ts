// @vitest-environment node
// Real-Chrome check that a board looks the same inside a Hermes Desktop reply as outside one: the catalog's example of
// every block is drawn twice, and every element's type, spacing and colours are compared. The rules below are the ones
// of the app (apps/desktop, Dec 2026) that reach into a reply; they outweighed ours, and a slide's title drew at 14px.
// Skipped (not failed) only when Chrome is not installed.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const CHROME = process.env.CHROME_BIN ?? [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => existsSync(path)) ?? "";
const src = join(dirname(fileURLToPath(import.meta.url)), "..");

const REPLY = ":root[data-shell=portal] :is([data-slot=aui_assistant-message-content],[data-room-transcript]) .aui-md";
const HOST_RULES = `
  h1,h2,h3,h4,h5,h6 { font-size: inherit; font-weight: inherit; }
  [data-slot=aui_assistant-message-content] .aui-md :where(p,li,blockquote,table,pre) { font-size: inherit; }
  [data-slot=aui_assistant-message-content] .aui-md :where(p) { margin-block: 12px 0; }
  ${REPLY} :where(p,li,blockquote) { line-height: inherit; }
  ${REPLY} :where(ul,ol) { margin-block: .25rem; padding-inline-start: 1.125rem; }
  ${REPLY} li { margin-block: .125rem; padding-inline-start: .125rem; }
  ${REPLY} :where(h1,h2,h3,h4) { color: rgb(1, 2, 3); font-weight: 600; margin-block: 1.25rem .5rem; line-height: 1.3; }
  ${REPLY} :where(h1,h2) { font-size: 1.15em; }
  ${REPLY} :where(h3,h4) { font-size: 1em; }
  ${REPLY} a:not(.ref) { color: inherit; text-decoration: underline; text-decoration-color: rgb(1, 2, 3); text-underline-offset: .2em; }
  ${REPLY} blockquote { margin-block: 12px 0; border-inline-start: 2px solid; color: rgb(1, 2, 3); padding-inline-start: .75rem; font-style: normal; }
  ${REPLY} table { font-size: 11px; }
  ${REPLY} :where(th,td) { border-color: rgb(1, 2, 3); }
  ${REPLY} th { color: rgb(1, 2, 3); font-weight: 500; }
`;

const entry = `
import { createRoot } from "react-dom/client";
import { Blocks } from ${JSON.stringify(join(src, "core/Blocks"))};
import { readBlocks } from ${JSON.stringify(join(src, "core/readBlocks"))};
import styles, { stylesInHermes } from ${JSON.stringify(join(src, "styles/index"))};
import catalog from ${JSON.stringify(join(src, "../../core/catalog.json"))};
const add = (css) => document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
add(${JSON.stringify(HOST_RULES)});
add(location.search === "?plain" ? styles : stylesInHermes());
const LOOKS = ["font-size", "font-weight", "font-style", "line-height", "color", "margin-top", "margin-bottom", "margin-left",
  "padding-left", "padding-top", "border-left-width", "border-bottom-color", "text-decoration-line"];
const drawn = () => document.querySelectorAll("#outside *").length;
for (const id of ["outside", "inside"]) createRoot(document.getElementById(id)).render(
  catalog.blocks.map((block) => <Blocks key={block.kind} blocks={readBlocks([block.example])} />));
let before = -1;
const timer = setInterval(() => {
  if (drawn() !== before || !before) { before = drawn(); return; }
  clearInterval(timer);
  const inside = [...document.querySelectorAll("#inside *")];
  const differ = [...document.querySelectorAll("#outside *")].flatMap((el, i) => {
    const a = getComputedStyle(el), b = getComputedStyle(inside[i]);
    return LOOKS.filter((name) => a.getPropertyValue(name) !== b.getPropertyValue(name)).map((name) =>
      el.tagName.toLowerCase() + "." + el.getAttribute("class") + " " + name + ": " + a.getPropertyValue(name) + " > " + b.getPropertyValue(name));
  });
  const out = document.createElement("pre");
  out.id = "out";
  out.textContent = encodeURIComponent(JSON.stringify({ elements: before, inside: inside.length, differ }));
  document.body.append(out);
}, 300);
`;

type Found = { elements: number; inside: number; differ: string[] };

function look(page: string, profile: string, query = ""): Found {
  const chrome = spawnSync(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", "--window-size=1000,1400",
    `--user-data-dir=${profile}`, "--virtual-time-budget=8000", "--force-prefers-reduced-motion", "--dump-dom", `file://${page}${query}`],
    { encoding: "utf8", timeout: 60_000, maxBuffer: 1 << 28 });
  const out = /<pre id="out">([^<]*)<\/pre>/.exec(chrome.stdout);
  if (!out) throw new Error(`the page never answered: ${chrome.stderr.slice(-400)}`);
  return JSON.parse(decodeURIComponent(out[1]));
}

describe.skipIf(!CHROME)("a board in a Hermes Desktop reply, in real Chrome", () => {
  it("looks as it does outside one", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "hoststyles-"));
    try {
      const built = await build({ stdin: { contents: entry, resolveDir: src, loader: "tsx" }, bundle: true, write: false,
        jsx: "automatic", format: "iife", loader: { ".css": "text" }, target: "es2022", logLevel: "silent",
        define: { "process.env.NODE_ENV": '"production"' } });
      const page = join(tmp, "page.html");
      writeFileSync(page, `<!doctype html><html data-shell="portal"><meta charset="utf-8"><body style="margin:0;font:14px/1.5 sans-serif">
        <div style="width:760px"><div id="outside"></div></div>
        <div style="width:760px" data-slot="aui_assistant-message-content"><div class="aui-md"><div id="inside"></div></div></div>
        <script>${built.outputFiles[0].text.replace(/<\/script/g, "<\\/script")}</script></body></html>`);
      // Without the weight the host's rules do win: the check can see what it is for.
      const plain = look(page, join(tmp, "a"), "?plain");
      expect(plain.differ.some((line) => line.startsWith("h3.hb-story-title font-size"))).toBe(true);
      const ours = look(page, join(tmp, "b"));
      expect(ours.elements).toBeGreaterThan(500);
      expect(ours.inside).toBe(ours.elements);
      expect(ours.differ).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }, 120_000);
});
