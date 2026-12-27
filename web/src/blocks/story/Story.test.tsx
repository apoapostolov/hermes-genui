/// <reference types="vite/client" />
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readBlocks } from "../../core/readBlocks";
import { Blocks } from "../../core/Blocks";
import { BlockActions } from "../../host/actions";
import { RenderCapabilities } from "../../core/renderCapabilities";
import { isTopLayer, popLayer, pushLayer } from "../../core/overlays";
import storyCss from "./story.css?raw";

afterEach(cleanup);

const solar = { type: "story", title: "Rooftop solar", slides: [
  { title: "Sunlight is the only fuel", text: "A roof turns **daylight** into power.", kind: "icon", icon: "sun" },
  { title: "A smaller bill", kind: "figure", value: 20000, unit: "₹", label: "saved a year" },
  { title: "Paid back in year 6", kind: "line", data: [0, 40000, 80000, 120000, 160000, 200000],
    x: ["0", "2", "4", "6", "8", "10"], unit: "₹", highlight: "6" },
  { title: "Where the power goes", kind: "flow", stops: ["Sun", { label: "Panel", icon: "sun" }, "Home"] },
  { title: "Kyoto", kind: "photo", image: "https://x.example/k.jpg", caption: "Fushimi Inari" },
  { title: "Ten years on", kind: "bars", items: [{ label: "Paid", value: 120000 }, { label: "Saved", value: 200000 }],
    unit: "₹", highlight: "Saved", button: { label: "Plan my roof", run: "Plan rooftop solar for my house" } },
  { title: "Words only" },
] };

const draw = () => render(<Blocks blocks={readBlocks([solar])} />);
const slides = (container: HTMLElement) => Array.from(container.querySelectorAll(".hb-story-slide"));
const onOnes = (container: HTMLElement) => slides(container).map((slide) => slide.getAttribute("data-on"));

describe("Story", () => {
  it("draws every slide, resting on the first", () => {
    const { container } = draw();
    // It opens with a slide of words, so its title is not written over the card as well; the slides wear it at the foot.
    expect(container.querySelector(".hb-card-title")).toBeNull();
    expect(slides(container)[1].querySelector(".hb-story-footer")?.textContent).toBe("Rooftop solar2");
    expect(slides(container).length).toBe(7);
    expect(onOnes(container)).toEqual(["true", "false", "false", "false", "false", "false", "false"]);
    expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("0");
    expect(container.querySelectorAll(".hb-story-seg").length).toBe(7);
    expect(container.querySelectorAll(".hb-story-seg-done").length).toBe(1);
    expect(screen.getByText("1 of 7")).toBeTruthy();
    // A screen reader is told where the story is, on a phone too (the row with "1 of 7" is for a mouse).
    const live = container.querySelector(".hb-story-live") as HTMLElement;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("Slide 1 of 7: Sunlight is the only fuel");
    // the words, with **bold** drawn as bold
    expect(container.querySelector(".hb-story-text strong")?.textContent).toBe("daylight");
  });

  it("keeps a slide's figure while the slide leaves, and counts from nothing when it comes back", () => {
    let clock = 0; let frames: FrameRequestCallback[] = [];
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const pass = (ms: number) => act(() => { clock += ms; const due = frames; frames = []; due.forEach((f) => f(clock)); });
    try {
      const { container } = draw();
      const shown = () => slides(container)[1].querySelector(".hb-story-count-up")?.textContent;
      const go = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
      go("Next slide");
      pass(2000); pass(2000);
      expect(shown()).toBe("₹20,000");
      go("Next slide");
      expect(onOnes(container)[1]).toBe("false");
      expect(shown()).toBe("₹20,000");
      pass(2000);
      go("Previous slide");
      expect(onOnes(container)[1]).toBe("true");
      expect(shown()).toBe("₹0");
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("draws each kind of picture", () => {
    const { container } = draw();
    const [icon, figure, line, flow, photo, bars, words] = slides(container);
    expect(icon.querySelector(".hb-story-icon svg")).not.toBeNull();
    // The figure waits at nothing until its slide is on; a screen reader is told the figure itself.
    expect(figure.querySelector(".hb-story-count-up")?.getAttribute("aria-label")).toBe("₹20,000");
    expect(figure.querySelector(".hb-story-count-up")?.getAttribute("role")).toBe("img");
    expect(figure.querySelector(".hb-story-count-up")?.textContent).toBe("₹0");
    expect(figure.getAttribute("data-layout")).toBe("number");
    expect(figure.querySelector(".hb-story-figure-label")?.textContent).toBe("saved a year");
    expect(line.querySelector(".hb-story-line-path")?.getAttribute("d")?.startsWith("M30.0 146.0L82.0")).toBe(true);
    expect(line.querySelector(".hb-story-line-mark")?.getAttribute("cx")).toBe("186");
    expect(line.querySelector(".hb-story-line-value-marked")?.textContent).toBe("₹1,20,000");
    expect(Array.from(line.querySelectorAll(".hb-story-line-tick")).map((tick) => tick.textContent)).toEqual(["6", "0", "10"]);
    expect(Array.from(flow.querySelectorAll(".hb-story-stop-label")).map((label) => label.textContent)).toEqual(["Sun", "Panel", "Home"]);
    // A stop without an icon shows its number in the order.
    expect(Array.from(flow.querySelectorAll(".hb-story-node")).map((node) => node.textContent)).toEqual(["1", "", "3"]);
    const img = photo.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("https://x.example/k.jpg");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(photo.querySelector("figcaption")?.textContent).toBe("Fushimi Inari");
    const widths = Array.from(bars.querySelectorAll<HTMLElement>(".hb-story-bar")).map((bar) => bar.style.width);
    expect(widths).toEqual(["60%", "100%"]);
    expect(bars.querySelectorAll(".hb-story-bar-quiet").length).toBe(1);
    // Every row keeps the longest value's room ("₹2,00,000" is 9 characters), so the bars end in line.
    expect((bars.querySelector(".hb-story-bars") as HTMLElement).style.getPropertyValue("--hb-story-value-ch")).toBe("9");
    // The last slide, of words only, closes the story as its title slide opened it.
    expect(words.getAttribute("data-layout")).toBe("title");
    expect(words.querySelector("h3.hb-story-title")?.textContent).toBe("Words only");
    expect(words.querySelector(".hb-story-footer")).toBeNull();
  });

  it("goes to a slide on a tap of its piece of the line, an arrow or a key", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Slide 3 of 7: Paid back in year 6" }));
    expect(onOnes(container).indexOf("true")).toBe(2);
    expect(container.querySelectorAll(".hb-story-seg-done").length).toBe(3);
    expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
    expect(onOnes(container).indexOf("true")).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Previous slide" }));
    expect(onOnes(container).indexOf("true")).toBe(2);
    const track = container.querySelector(".hb-story-track") as HTMLElement;
    fireEvent.keyDown(track, { key: "ArrowLeft" });
    fireEvent.keyDown(track, { key: "ArrowLeft" });
    fireEvent.keyDown(track, { key: "ArrowLeft" });   // never before the first
    expect(onOnes(container).indexOf("true")).toBe(0);
    expect((screen.getByRole("button", { name: "Previous slide" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("follows the row once a swipe has come to rest", () => {
    vi.useFakeTimers();
    try {
      const { container } = draw();
      const track = container.querySelector(".hb-story-track") as HTMLElement;
      Object.defineProperty(track, "clientWidth", { value: 350, configurable: true });
      track.scrollLeft = 700;
      fireEvent.scroll(track);
      expect(onOnes(container).indexOf("true")).toBe(0);   // still moving
      vi.advanceTimersByTime(60);
      fireEvent.scroll(track);
      vi.advanceTimersByTime(60);
      expect(onOnes(container).indexOf("true")).toBe(0);
      fireEvent.scroll(track);
      act(() => { vi.advanceTimersByTime(120); });         // still for long enough: it rests
      expect(onOnes(container).indexOf("true")).toBe(2);
      expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("2");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends the button's message, only from the slide it is on, and not where there is no chat", () => {
    const send = vi.fn();
    const actions = { send } as any;
    const { container, unmount } = render(
      <BlockActions.Provider value={actions}><Blocks blocks={readBlocks([solar])} /></BlockActions.Provider>);
    const button = screen.getByText("Plan my roof") as HTMLButtonElement;
    expect(button.tabIndex).toBe(-1);                       // its slide is not the one shown
    expect(slides(container)[5].getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Slide 6 of 7: Ten years on" }));
    expect(button.tabIndex).toBe(0);
    fireEvent.click(button);
    expect(send).toHaveBeenCalledWith("Plan rooftop solar for my house");
    // Moving on by a key while the button has focus leaves focus on the row, not on a slide no longer shown.
    button.focus();
    fireEvent.keyDown(button, { key: "ArrowRight" });
    expect(button.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(container.querySelector(".hb-story-track"));
    unmount();
    const none = { externalResources: true, trackerManagement: true, chatActions: false, completeDraftedForms: true };
    render(<RenderCapabilities.Provider value={none}><Blocks blocks={readBlocks([solar])} /></RenderCapabilities.Provider>);
    expect((screen.getByText("Plan my roof") as HTMLButtonElement).disabled).toBe(true);
  });

  it("draws the blocks a slide holds after its title and words, each at its own size", () => {
    const withBlocks = { type: "story", slides: [
      { title: "Revenue by quarter", text: "Up every quarter.", children: [
        { type: "kpis", items: [{ label: "Revenue", value: 72275, unit: "₹Cr" }] },
        { type: "text", text: "A note under the figures." }] },
      { title: "Words only" },
    ] };
    const { container } = render(<Blocks blocks={readBlocks([withBlocks])} />);
    const [first] = slides(container);
    expect(first.querySelector(".hb-story-stage")).toBeNull();
    expect(Array.from(first.querySelector(".hb-story-body")!.children).map((el) => el.className)).toEqual(["hb-story-words", "hb-story-blocks"]);
    const blocks = Array.from(first.querySelectorAll<HTMLElement>(".hb-story-block"));
    expect(blocks.map((el) => el.dataset.kind)).toEqual(["kpis", "text"]);
    expect(blocks[0].style.getPropertyValue("--hb-px")).toBe("1.42px");   // before it is laid out: a slide 720 wide
    expect(first.querySelector(".hb-story-blocks")?.textContent).toContain("Revenue");
    expect(first.querySelector(".hb-story-blocks")?.textContent).toContain("A note under the figures.");
  });

  it("keeps a slide it does not rest on out of reach", () => {
    const { container } = draw();
    expect(slides(container).map((slide) => slide.hasAttribute("inert"))).toEqual([false, true, true, true, true, true, true]);
    fireEvent.click(screen.getByLabelText("Next slide"));
    expect(slides(container).map((slide) => slide.hasAttribute("inert"))).toEqual([true, false, true, true, true, true, true]);
  });

  it("stacks its slides for a fade, shows the one it is on, and follows the row as it moves", () => {
    const faded = { ...solar, transition: "fade" };
    const { container } = render(<Blocks blocks={readBlocks([faded])} />);
    const track = container.querySelector(".hb-story-track") as HTMLElement;
    const shown = () => slides(container).map((slide) => (slide as HTMLElement).style.getPropertyValue("--hb-story-shown"));
    expect(track.getAttribute("data-transition")).toBe("fade");
    expect(track.style.getPropertyValue("--hb-story-count")).toBe("7");
    expect(track.querySelectorAll(":scope > .hb-story-stack > .hb-story-slide").length).toBe(7);
    expect(track.querySelectorAll(":scope > .hb-story-pane").length).toBe(7);
    expect(shown()).toEqual(["1", "0", "0", "0", "0", "0", "0"]);
    // A tap on the arrow: where there is nothing to scroll (as here), the stack shows the new slide at once.
    fireEvent.click(screen.getByLabelText("Next slide"));
    expect(shown()).toEqual(["0", "1", "0", "0", "0", "0", "0"]);
    // A swipe a quarter of the way from the second slide to the third: the second is half gone, the third not yet seen.
    Object.defineProperty(track, "clientWidth", { value: 400, configurable: true });
    track.scrollLeft = 500;
    fireEvent.scroll(track);
    expect(shown()).toEqual(["0", "0.5", "0", "0", "0", "0", "0"]);
    // Without a transition the slides are stacked just the same: story.css pushes one after the other.
    cleanup();
    const plain = draw().container.querySelector(".hb-story-track") as HTMLElement;
    expect(plain.getAttribute("data-transition")).toBe("slide");
    expect(plain.querySelectorAll(".hb-story-pane").length).toBe(7);
  });

  it("says so in words where photos are off", () => {
    const off = { externalResources: false, trackerManagement: true, chatActions: true, completeDraftedForms: true };
    const { container } = render(<RenderCapabilities.Provider value={off}><Blocks blocks={readBlocks([solar])} /></RenderCapabilities.Provider>);
    expect(container.querySelector(".hb-story-photo")).toBeNull();
    expect(container.querySelector(".hb-story-nophoto")?.textContent).toBe("Fushimi Inari");
  });

  it("starts every motion from the slide being on, and stills them all when less motion is asked for", () => {
    // Every rule that sets an animation: its selector, read from the stylesheet as "selector { body }".
    const rules = Array.from(storyCss.matchAll(/([^{}]+)\{([^{}]*)\}/g));
    // The one that is not a slide's own motion: the progress piece that fills while a presented story plays itself.
    const moving = rules.filter(([, , body]) => /animation(-[a-z-]+)?:/.test(body)).map(([, selector]) => selector.trim())
      .filter((selector) => !selector.includes(".hb-story-seg-filling"));
    expect(moving.length).toBeGreaterThan(8);
    // (Or it stops one, or it is the slide that leaves.)
    for (const selector of moving) expect(selector).toMatch(/\.hb-story-slide(\[data-on="true"\]|:not\(\[data-on="true"\]\)|\[data-leaving="true"\]|\[data-on="true"\]:is)/);
    // What arrives leaves no transform behind: one that stayed would hold a chart's full-window detail in the slide.
    for (const [, , body] of rules) if (/animation: hb-story-(enter|arrive|grow-in|up|settle)/.test(body)) expect(body).toMatch(/backwards|animation-delay/);
    expect(storyCss).toContain("@media (prefers-reduced-motion: reduce)");
    // The dot's start is written as a delay: in the animation shorthand a lone time would be the duration.
    const dot = rules.find(([, selector]) => selector.includes(".hb-story-flow-dot") && selector.includes("data-on"));
    expect(dot?.[2]).toContain("animation-delay: 0.3s");
  });
});

describe("Story, presented full screen", () => {
  const screenOf = (container: HTMLElement) => container.querySelector("dialog.hb-story-show") as HTMLDialogElement | null;

  it("opens over the page on the slide the card was on, and the card's own slides rest behind it", () => {
    const { container } = draw();
    expect(screenOf(container)).toBeNull();
    fireEvent.click(screen.getByLabelText("Next slide"));
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    expect(full.hasAttribute("open")).toBe(true);
    expect(full.getAttribute("aria-label")).toBe("Rooftop solar");
    expect(full.style.getPropertyValue("--hb-story-ground")).toBe("#ffffff");
    const shown = full.querySelector(".hb-story-showing") as HTMLElement;
    expect(shown.getAttribute("data-at")).toBe("1");
    expect(Array.from(full.querySelectorAll(".hb-story-slide")).map((slide) => slide.getAttribute("data-on")))
      .toEqual(["false", "true", "false", "false", "false", "false", "false"]);
    // Nothing plays behind the screen.
    const card = container.querySelector(".hb-story > .hb-story-card") as HTMLElement;
    expect(Array.from(card.querySelectorAll(".hb-story-slide")).every((slide) => slide.getAttribute("data-on") === "false")).toBe(true);
    // The full screen has no "Present" of its own, and one screen is all there is.
    expect(within(full).queryByRole("button", { name: "Present" })).toBeNull();
    expect(container.querySelectorAll("dialog").length).toBe(1);
  });

  it("closes with its button or Escape, and the card goes to the slide it was left on", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    let full = screenOf(container)!;
    fireEvent.click(within(full).getByLabelText("Next slide"));
    fireEvent.click(within(full).getByLabelText("Next slide"));
    fireEvent.click(within(full).getByLabelText("Close"));
    expect(screenOf(container)).toBeNull();
    expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("2");
    expect(onOnes(container)[2]).toBe("true");
    // Escape reaches a modal dialog as "cancel".
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    full = screenOf(container)!;
    fireEvent(full, new Event("cancel", { cancelable: true }));
    expect(screenOf(container)).toBeNull();
  });

  it("says when it is playing, so a list's rows can arrive one at a time (story.css)", () => {
    vi.useFakeTimers();
    const points = { type: "list", ranked: true, items: [{ title: "First", value: "1" }, { title: "Second", value: "2" }] };
    const deck = { type: "story", slides: [{ title: "Points", children: [points] }, { title: "End" }] };
    const { container } = render(<Blocks blocks={readBlocks([deck])} />);
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    const playing = () => full.querySelector(".hb-story-showing")?.getAttribute("data-playing");
    expect(playing()).toBe("false");
    fireEvent.click(within(full).getByRole("button", { name: "Play" }));
    expect(playing()).toBe("true");
    expect(full.querySelectorAll('.hb-story-slide[data-on="true"] .hb-list > *')).toHaveLength(2);
    fireEvent.click(within(full).getByRole("button", { name: "Pause" }));
    expect(playing()).toBe("false");
    vi.useRealTimers();
  });

  it("plays itself: each slide stays its time, the last one ends it, and Play there starts over", () => {
    vi.useFakeTimers();
    const short = { type: "story", slides: [{ title: "One" }, { title: "Two" }, { title: "Three" }] };
    const { container } = render(<Blocks blocks={readBlocks([short])} />);
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    const at = () => full.querySelector(".hb-story-showing")?.getAttribute("data-at");
    const pieces = () => Array.from(full.querySelectorAll(".hb-story-seg")).map((seg) => seg.className.replace("hb-story-seg", "").trim());
    fireEvent.click(within(full).getByRole("button", { name: "Play" }));
    expect(pieces()).toEqual(["hb-story-seg-filling", "", ""]);
    expect((full.querySelector(".hb-story-seg") as HTMLElement).style.getPropertyValue("--hb-story-stay")).toBe("4500ms");
    act(() => { vi.advanceTimersByTime(4400); });
    expect(at()).toBe("0");
    act(() => { vi.advanceTimersByTime(200); });
    expect(at()).toBe("1");
    act(() => { vi.advanceTimersByTime(4600); });
    expect(at()).toBe("2");
    expect(within(full).getByRole("button", { name: "Pause" })).toBeTruthy();
    act(() => { vi.advanceTimersByTime(4600); });
    // The last slide has had its time: the story stops there.
    expect(at()).toBe("2");
    expect(pieces()).toEqual(["hb-story-seg-done", "hb-story-seg-done", "hb-story-seg-done"]);
    fireEvent.click(within(full).getByRole("button", { name: "Play" }));
    expect(at()).toBe("0");
    fireEvent.click(within(full).getByRole("button", { name: "Pause" }));
    act(() => { vi.advanceTimersByTime(20000); });
    expect(at()).toBe("0");
    vi.useRealTimers();
  });

  it("takes the arrow keys wherever the focus is, but leaves them to a field that uses them", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    const at = () => full.querySelector(".hb-story-showing")?.getAttribute("data-at");
    fireEvent.keyDown(within(full).getByRole("button", { name: "Play" }), { key: "ArrowRight" });
    expect(at()).toBe("1");
    const field = document.createElement("input");
    full.querySelector(".hb-story-slide")!.appendChild(field);
    fireEvent.keyDown(field, { key: "ArrowRight" });
    expect(at()).toBe("1");
  });
});

describe("Story, presented full screen: with other things on the page", () => {
  const screenOf = (container: HTMLElement) => container.querySelector("dialog.hb-story-show") as HTMLDialogElement | null;
  const escape = () => {
    const key = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    window.dispatchEvent(key);
    return key;
  };

  it("leaves Escape to a layer opened over it, and takes it back when that layer is gone", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    // Nothing over the story: the key is the dialog's own (it closes on the browser's "cancel").
    expect(escape().defaultPrevented).toBe(false);
    // A chart's detail opens over it: the key is stopped from closing the dialog under that layer.
    const detail = pushLayer();
    expect(escape().defaultPrevented).toBe(true);
    expect(screenOf(container)).not.toBeNull();
    popLayer(detail);
    expect(escape().defaultPrevented).toBe(false);
    // Closed, it listens no more and is no layer itself.
    fireEvent.click(within(screenOf(container)!).getByLabelText("Close"));
    const other = pushLayer();
    expect(isTopLayer(other)).toBe(true);
    expect(escape().defaultPrevented).toBe(false);
    popLayer(other);
  });

  it("opens a block's details inside the full screen, closes them with a press that turns no slide, and with the slide", () => {
    let width = 1200;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      let box = [0, 0, 0, 0];
      if (this.matches("dialog, .hb-blocks")) box = [0, 0, width, 800];
      if (this.matches(".hb-info-mark")) box = [40, 100, 22, 22];
      if (this.matches(".hb-info-panel")) box = [0, 0, 340, 300];
      return new DOMRect(...box);
    });
    try {
      const noted = { type: "callout", text: "Open daily", info: [{ type: "text", text: "Not on Diwali" }], info_title: "Hours" };
      const deck = { type: "story", slides: [{ title: "Visit", children: [noted] }, { title: "End" }] };
      const { container } = render(<Blocks blocks={readBlocks([deck])} />);
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      const full = screenOf(container)!;
      const at = () => full.querySelector(".hb-story-showing")?.getAttribute("data-at");
      const panel = () => container.querySelector(".hb-info-panel");
      const open = () => fireEvent.click(within(full).getByRole("button", { name: /^Details/ }));
      open();
      expect(panel()?.parentElement).toBe(full);
      expect(panel()?.textContent).toContain("Not on Diwali");
      // The keys are the details' while they are open, and Escape closes them alone.
      fireEvent.keyDown(panel()!, { key: "ArrowRight" });
      expect(at()).toBe("0");
      fireEvent.keyDown(panel()!, { key: "Escape" });
      expect(panel()).toBeNull();
      expect(screenOf(container)).not.toBeNull();
      // A press on the slide closes them and turns nothing; the next one goes on.
      open();
      const track = full.querySelector(".hb-story-track") as HTMLElement;
      const press = () => { fireEvent.pointerDown(track); fireEvent.click(track, { clientX: 900 }); };
      press();
      expect(panel()).toBeNull();
      expect(at()).toBe("0");
      press();
      expect(at()).toBe("1");
      // Left by its slide's own button, a slide takes its details with it.
      fireEvent.click(within(full).getByLabelText("Previous slide"));
      open();
      fireEvent.click(within(full).getByLabelText("Next slide"));
      expect(panel()).toBeNull();
      // On a narrow screen the details stand in the slide itself, and a tap beside them goes on.
      fireEvent.click(within(full).getByLabelText("Close"));
      width = 400;
      fireEvent.click(screen.getByLabelText("Previous slide"));
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      const narrow = screenOf(container)!;
      fireEvent.click(within(narrow).getByRole("button", { name: /^Details/ }));
      expect(narrow.querySelector(".hb-info-peek")).not.toBeNull();
      const row = narrow.querySelector(".hb-story-track") as HTMLElement;
      fireEvent.pointerDown(row);
      fireEvent.click(row, { clientX: 900 });
      expect(narrow.querySelector(".hb-story-showing")?.getAttribute("data-at")).toBe("1");
      expect(narrow.querySelector(".hb-info-peek")).toBeNull();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("hears the keys with the focus on the screen itself, as after a press on an empty corner", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    expect(full.tabIndex).toBe(-1);
    fireEvent.keyDown(full, { key: "PageDown" });
    expect(full.querySelector(".hb-story-showing")?.getAttribute("data-at")).toBe("1");
  });

  it("moves on Page Down when the page used the key first, as Hermes does to scroll the chat", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    const at = () => full.querySelector(".hb-story-showing")?.getAttribute("data-at");
    // Hermes listens on the window, before anything on the page.
    const scrollsTheChat = (event: KeyboardEvent) => event.preventDefault();
    window.addEventListener("keydown", scrollsTheChat, true);
    try {
      fireEvent.keyDown(full, { key: "PageDown" });
      expect(at()).toBe("1");
      fireEvent.keyDown(full, { key: "PageUp" });
      expect(at()).toBe("0");
      // With Control it is Hermes' next chat, and any other key it used is its own.
      fireEvent.keyDown(full, { key: "PageDown", ctrlKey: true });
      fireEvent.keyDown(full, { key: "ArrowRight" });
      expect(at()).toBe("0");
    } finally {
      window.removeEventListener("keydown", scrollsTheChat, true);
    }
    // Hermes' mark for what covers its window keeps a space and letters out of the message box behind.
    expect(full.matches("[data-overlay-surface]")).toBe(true);
  });

  it("draws the card's slides afresh when the full screen is left, so their blocks show what was done there", () => {
    const { container } = draw();
    const before = slides(container)[0];
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    fireEvent.click(within(screenOf(container)!).getByLabelText("Close"));
    const after = slides(container)[0];
    expect(after).not.toBe(before);
    expect(after.isConnected).toBe(true);
    expect(before.isConnected).toBe(false);
  });

  it("learns of a close it did not ask for", () => {
    const { container } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = screenOf(container)!;
    // A close that arrives while the dialog is open (a development build closes and reopens it) is not one.
    fireEvent(full, new Event("close"));
    expect(screenOf(container)).not.toBeNull();
    full.removeAttribute("open");
    fireEvent(full, new Event("close"));
    expect(screenOf(container)).toBeNull();
  });
});

describe("Story: a block on a slide that uses the arrow keys keeps them", () => {
  it("does not change slide for a key a block already used", () => {
    const { container } = draw();
    const chart = document.createElement("div");
    chart.tabIndex = 0;
    chart.addEventListener("keydown", (event) => event.preventDefault());   // as a chart stepping to its next bar does
    slides(container)[0].appendChild(chart);
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("0");
  });
});

describe("Story: a title slide", () => {
  it("puts a words-only slide's words under its title, in the middle, and nowhere else", () => {
    const story = { type: "story", slides: [{ title: "One year of the café", text: "What sold, and **when**." }, { title: "Two" }] };
    const { container } = render(<Blocks blocks={readBlocks([story])} />);
    const [first, second] = slides(container);
    expect(first.getAttribute("data-layout")).toBe("title");
    expect(first.querySelectorAll(".hb-story-text").length).toBe(1);
    expect(first.querySelector(".hb-story-words .hb-story-text")?.textContent).toBe("What sold, and when.");
    expect(second.querySelector(".hb-story-text")).toBeNull();
  });
});

describe("Story: a field on a slide keeps its arrow keys", () => {
  it("does not change slide when an arrow key is pressed inside a field", () => {
    const { container } = draw();
    const field = document.createElement("input");
    slides(container)[0].appendChild(field);
    fireEvent.keyDown(field, { key: "ArrowRight" });
    expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("0");
    fireEvent.keyDown(container.querySelector(".hb-story-track") as HTMLElement, { key: "ArrowRight" });
    expect(container.querySelector(".hb-story")?.getAttribute("data-at")).toBe("1");
  });
});

describe("Story: a presentation", () => {
  const deck = { type: "story", title: "Rooftop solar: is it worth it?", by: "Family budget", slides: [
    { title: "Saved a year", value: 20000, unit: "₹" },
    { title: "Why now", points: ["Panels cost half", "Pune: opens in March", "Bills rise"] },
    { title: "Three quotes" },
  ] };
  const root = (container: HTMLElement) => container.querySelector(".hb-story") as HTMLElement;
  const present = (block: object = deck) => {
    const { container } = render(<Blocks blocks={readBlocks([block])} />);
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const full = container.querySelector("dialog.hb-story-show") as HTMLElement;
    const show = full.querySelector(".hb-story-showing") as HTMLElement;
    const press = (key: string, more = {}) => fireEvent.keyDown(full.querySelector(".hb-story-track")!, { key, ...more });
    const out = () => Array.from(full.querySelectorAll('.hb-story-slide[data-on="true"] .hb-story-point')).map((point) => point.getAttribute("data-out"));
    return { container, full, show, press, out, at: () => show.getAttribute("data-at") };
  };

  it("opens with a slide made from its title, and closes with its last words", () => {
    const { container } = render(<Blocks blocks={readBlocks([deck])} />);
    expect(slides(container).map((slide) => slide.getAttribute("data-layout"))).toEqual(["title", "number", "points", "title"]);
    expect(slides(container)[0].textContent).toBe("Rooftop solaris it worth it?Family budget");
  });

  it("shows a slide's points one for each press on the full screen, and takes them back one by one", () => {
    const { press, out, at } = present();
    press("ArrowRight");
    press(" ");
    expect(at()).toBe("2");
    expect(out()).toEqual(["true", "false", "false"]);
    press("PageDown");
    press("Enter");
    expect(out()).toEqual(["true", "true", "true"]);
    expect(at()).toBe("2");
    press("ArrowLeft");
    expect(out()).toEqual(["true", "true", "false"]);
    press("ArrowRight");
    press("ArrowRight");
    expect(at()).toBe("3");
    // Coming back, or by a jump, the slide is complete.
    press("PageUp");
    expect(at()).toBe("2");
    expect(out()).toEqual(["true", "true", "true"]);
    press("Home");
    expect(at()).toBe("0");
    press("End");
    expect(at()).toBe("3");
  });

  it("goes on with a tap on the slide and back with one on its left, but leaves a block and a button their taps", () => {
    const { full, at } = present();
    const track = full.querySelector(".hb-story-track") as HTMLElement;
    track.getBoundingClientRect = () => ({ left: 0, width: 900 }) as DOMRect;
    fireEvent.click(track, { clientX: 700 });
    expect(at()).toBe("1");
    fireEvent.click(track, { clientX: 100 });
    expect(at()).toBe("0");
    const block = document.createElement("div");
    block.className = "hb-story-block";
    track.appendChild(block);
    fireEvent.click(block, { clientX: 700 });
    expect(at()).toBe("0");
  });

  it("shows every point at once in a reply, where the page keeps its own keys", () => {
    const { container } = render(<Blocks blocks={readBlocks([deck])} />);
    const track = container.querySelector(".hb-story-track") as HTMLElement;
    fireEvent.keyDown(track, { key: "ArrowRight" });
    fireEvent.keyDown(track, { key: "ArrowRight" });
    expect(Array.from(slides(container)[2].querySelectorAll(".hb-story-point")).every((point) => point.getAttribute("data-out") === "true")).toBe(true);
    fireEvent.keyDown(track, { key: " " });
    fireEvent.keyDown(track, { key: "PageDown" });
    expect(root(container).getAttribute("data-at")).toBe("2");
  });

  it("gives each point its time while it plays", () => {
    vi.useFakeTimers();
    try {
      const { full, press, out, at } = present();
      press("ArrowRight");
      press("ArrowRight");
      fireEvent.click(within(full).getByRole("button", { name: "Play" }));
      expect(out()).toEqual(["true", "false", "false"]);
      act(() => { vi.advanceTimersByTime(2200); });   // "Panels cost half": 1400 and 16 letters of 45
      expect(out()).toEqual(["true", "true", "false"]);
      act(() => { vi.advanceTimersByTime(2300); });
      expect(out()).toEqual(["true", "true", "true"]);
      expect(at()).toBe("2");
      act(() => { vi.advanceTimersByTime(4600); });
      expect(at()).toBe("3");
    } finally {
      vi.useRealTimers();
    }
  });

  it("changes its theme with a tap, on the full screen and on the card alike", () => {
    const { container, full, show } = present();
    expect(show.getAttribute("data-deck")).toBe("paper");   // one slide of three holds a number
    fireEvent.click(within(full).getByRole("button", { name: "Theme" }));
    fireEvent.click(within(full).getByRole("button", { name: /Signal/ }));
    expect(show.getAttribute("data-deck")).toBe("signal");
    expect(show.getAttribute("data-flood")).toBe("true");   // its title slide is on solid blue
    expect(root(container).getAttribute("data-deck")).toBe("signal");
    // Escape closes the row of themes, not the presentation.
    fireEvent.keyDown(within(full).getByRole("button", { name: "Theme" }), { key: "Escape" });
    expect(full.querySelector(".hb-story-theme-row")).toBeNull();
    expect(full.isConnected).toBe(true);
  });

  it("shows its bars while they are used, and then only the slide", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<Blocks blocks={readBlocks([deck])} />);
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      const full = container.querySelector("dialog")!;
      const show = full.querySelector(".hb-story-showing")!;
      expect(show.getAttribute("data-idle")).toBe("false");
      act(() => { vi.advanceTimersByTime(2600); });
      expect(show.getAttribute("data-idle")).toBe("true");
      // A key moves the slides and leaves the bars away; the mouse brings them back.
      fireEvent.keyDown(full.querySelector(".hb-story-track")!, { key: "ArrowRight" });
      expect(show.getAttribute("data-idle")).toBe("true");
      fireEvent.pointerMove(full);
      expect(show.getAttribute("data-idle")).toBe("false");
      expect(root(container).getAttribute("data-idle")).toBe("false");   // the card's bars never go
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays, in the window, when the screen is given back while something is open over the slide", async () => {
    let screenOf: Element | null = null;
    const page = document.documentElement as any;
    Object.defineProperty(document, "fullscreenElement", { get: () => screenOf, configurable: true });
    page.requestFullscreen = () => { screenOf = page; return Promise.resolve(); };
    const exit = vi.fn(() => { screenOf = null; return Promise.resolve(); });
    (document as any).exitFullscreen = exit;
    const changed = () => act(() => { document.dispatchEvent(new Event("fullscreenchange")); });
    try {
      const { container } = render(<Blocks blocks={readBlocks([deck])} />);
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      await act(async () => {});
      const full = container.querySelector("dialog")!;
      fireEvent.click(within(full).getByRole("button", { name: "Theme" }));
      screenOf = null;
      changed();
      expect(container.querySelector("dialog")).not.toBeNull();
      fireEvent.click(within(full).getByRole("button", { name: "Close" }));
      expect(container.querySelector("dialog")).toBeNull();
      expect(exit).not.toHaveBeenCalled();
      // A page that was full screen already is left as it was.
      screenOf = page;
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      fireEvent.click(within(container.querySelector("dialog")!).getByRole("button", { name: "Close" }));
      expect(exit).not.toHaveBeenCalled();
    } finally {
      delete page.requestFullscreen;
      delete (document as any).exitFullscreen;
      delete (document as any).fullscreenElement;
    }
  });

  it("asks for the whole screen, opens once that is settled, and ends when the screen is given back", async () => {
    let screenOf: Element | null = null;
    const page = document.documentElement as any;
    Object.defineProperty(document, "fullscreenElement", { get: () => screenOf, configurable: true });
    page.requestFullscreen = () => { screenOf = page; return Promise.resolve(); };
    (document as any).exitFullscreen = () => { screenOf = null; return Promise.resolve(); };
    try {
      const { container } = render(<Blocks blocks={readBlocks([deck])} />);
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      await act(async () => {});
      expect(container.querySelector("dialog")).not.toBeNull();
      screenOf = null;
      act(() => { document.dispatchEvent(new Event("fullscreenchange")); });
      expect(container.querySelector("dialog")).toBeNull();
      // Refused: it opens over the window all the same.
      page.requestFullscreen = () => Promise.reject(new TypeError("no"));
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      await act(async () => {});
      expect(container.querySelector("dialog")).not.toBeNull();
      fireEvent.click(within(container.querySelector("dialog")!).getByRole("button", { name: "Close" }));
      // Never answered (a browser inside another app): it opens over the window after a moment.
      vi.useFakeTimers();
      page.requestFullscreen = () => new Promise(() => {});
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      expect(container.querySelector("dialog")).toBeNull();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(container.querySelector("dialog")).not.toBeNull();
      // Answered late after all: it stays open.
      screenOf = page;
      act(() => { document.dispatchEvent(new Event("fullscreenchange")); });
      expect(container.querySelector("dialog")).not.toBeNull();
    } finally {
      vi.useRealTimers();
      delete page.requestFullscreen;
      delete (document as any).exitFullscreen;
      delete (document as any).fullscreenElement;
    }
  });
});
