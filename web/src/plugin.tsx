// The Hermes Desktop half: claims the `::blocks{id="..."}` tag and draws the stored blocks inside the reply. Buttons,
// tiles and forms in them act through the app's composer; checklists save their ticks through the plugin's REST routes.
// It also puts the ✦ prompt button in the message box.
import * as sdk from "@hermes/plugin-sdk";
import { host, TRANSCRIPT_DIRECTIVE_AREA } from "@hermes/plugin-sdk";
import { composerActions, type SendOptions } from "./host/actions";
import { installLinkOpener } from "./host/links";
import { registerBlocksTag } from "./host/register";
import { registerLive } from "./live/register";
import { openAndFill } from "./live/open";
import { pageLayer } from "./host/pageLayer";
import { registerPrompts } from "./prompts/register";
import { stylesInHermes } from "./styles";

const ID = "hermes-genui";
const STYLE_ID = "hermes-genui-css";

/** Adds the plugin's stylesheet once; on a hot reload the same element gets the new rules. */
function injectStyles(): void {
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = stylesInHermes();
}

// One link opener per page, kept across hot reloads: a reload swaps it for the new one rather than adding a second.
const LINKS_KEY = "__hermesGenuiLinks";

/** Hermes Desktop drops `target="_blank"` windows (see host/links.ts), so a board's links go through the app's
 *  openExternal door there. The Webapp is a browser tab that opens them itself, so nothing is installed there. */
function openLinksOutside(ctx: any): void {
  const desktop = (window as any).hermesDesktop;
  const scope = window as any;
  scope[LINKS_KEY]?.();
  scope[LINKS_KEY] = undefined;
  if (!desktop) return;
  const open = (url: string) =>
    typeof ctx?.os?.openExternal === "function" ? ctx.os.openExternal(url) : desktop.openExternal?.(url);
  scope[LINKS_KEY] = installLinkOpener(document, open);
}

export default {
  id: ID,
  name: "Hermes GenUI",
  register(ctx: any) {
    injectStyles();
    openLinksOutside(ctx);
    // host.composer is looked up on each tap, not once here, so a composer the app sets up later is still found.
    // opts rides along: a block that forces its own message (a follow-up tapped from a board's strip, a ticked
    // table selection) must not lose that at this seam. Each tag's taps and REST calls go to the chat that shows
    // it (#98, #126).
    const sendIn = (sessionId?: string) => (text: string, opts?: SendOptions) =>
      composerActions(host?.composer, sessionId).send(text, opts);
    const fillIn = (sessionId?: string) => (text: string) => composerActions(host?.composer, sessionId).fill(text);
    registerBlocksTag(ctx, { area: TRANSCRIPT_DIRECTIVE_AREA, sendIn, fillIn });
    // The plugin's pages: Today, an assembled dashboard, and each kept dashboard.
    // A tap on a page opens a chat first: a page has no message box.
    // The promise goes to the page, so a block's send can answer with what the fill acknowledged.
    const open = (text: string) => openAndFill(text, host ?? {});
    registerLive(ctx, open);
    // The ✦ button. Its composer slot is not told which chat it sits in, so a pick goes to the focused chat (the
    // one whose message box was just used), through the same fill the boards use.
    registerPrompts(ctx, {
      fill: (text) => fillIn(host?.state?.focusedSessionId?.get() ?? undefined)(text),
      viewport: host?.state?.viewport,
      // Read off the whole SDK, not imported by name: an app without its dialog would refuse to load a named import.
      layer: pageLayer(sdk),
    });
  },
};
