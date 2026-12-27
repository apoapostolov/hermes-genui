import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Blocks } from "../../core/Blocks";
import { readBlocks, readBlocksNoted } from "../../core/readBlocks";
import { RenderCapabilities } from "../../core/renderCapabilities";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const url = "https://youtu.be/aqz-KE-bpKQ";
const clip = { type: "video", url, title: "The tide", caption: "Watch the far side.", name: "Tides, explained", by: "TED-Ed" };
const file = { type: "video", url: "https://x.example/tide.mp4" };
const draw = (...blocks: unknown[]) => render(<Blocks blocks={readBlocks(blocks)} />);
const player = (within: ParentNode = document) => within.querySelector("iframe, video");
const play = () => screen.getByRole("button", { name: /^Play/ });

/** The page as Hermes Desktop has it: a file, not a web address. */
function asDesktop(desktop: object) {
  vi.stubGlobal("location", { protocol: "file:", origin: "null", search: "" });
  vi.stubGlobal("hermesDesktop", desktop);
}

describe("a video", () => {
  it("shows its cover and loads no player until play is pressed", () => {
    draw(clip);
    expect(player()).toBeNull();
    expect(document.querySelector(".hb-video-picture")?.getAttribute("src")).toContain("i.ytimg.com/vi/aqz-KE-bpKQ/");
    expect(document.querySelector(".hb-video-picture")?.getAttribute("referrerpolicy")).toBe("no-referrer");
    fireEvent.click(play());
    const frame = player() as HTMLIFrameElement;
    expect(frame.src).toContain("https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?");
    // The player may not move the page it stands in.
    expect(frame.getAttribute("sandbox")).not.toContain("top-navigation");
  });

  it("gives the keys to Stop as it starts, and back to play when it is stopped", () => {
    draw(clip);
    fireEvent.click(play());
    const stop = screen.getByRole("button", { name: "Stop" });
    expect(document.activeElement).toBe(stop);
    fireEvent.click(stop);
    expect(player()).toBeNull();
    expect(document.activeElement).toBe(play());
  });

  it("says where it is from and leads there", () => {
    draw(clip);
    const link = screen.getByRole("link", { name: /YouTube · TED-Ed/ });
    expect(link.getAttribute("href")).toBe("https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  });

  it("tries the smaller picture, then shows the video's name", () => {
    draw({ ...clip, title: undefined });
    fireEvent.error(document.querySelector(".hb-video-picture")!);
    const second = document.querySelector(".hb-video-picture") as HTMLImageElement;
    expect(second.src).toContain("hqdefault");
    // YouTube's grey stand-in arrives as a picture of its own, 120px wide.
    Object.defineProperty(second, "naturalWidth", { value: 120 });
    fireEvent.load(second);
    expect(document.querySelector(".hb-video-picture")).toBeNull();
    expect(document.querySelector(".hb-video-name")?.textContent).toBe("Tides, explained");
  });

  it("plays a file in the browser's own player, and leads to it when it does not load", () => {
    draw(file);
    fireEvent.click(play());
    expect(player()?.tagName).toBe("VIDEO");
    fireEvent.error(player()!);
    expect(player()).toBeNull();
    const link = screen.getByRole("link", { name: /^Watch/ });
    expect(link.getAttribute("href")).toBe("https://x.example/tide.mp4");
    // The keys stay with the video, so on the full screen they still turn the slide.
    expect(document.activeElement).toBe(link);
  });

  it("can be played again once a live update brings another file", () => {
    const { rerender } = draw(file);
    fireEvent.click(play());
    fireEvent.error(player()!);
    rerender(<Blocks blocks={readBlocks([{ ...file, url: "https://x.example/other.mp4" }])} />);
    fireEvent.click(play());
    expect(player()?.getAttribute("src")).toBe("https://x.example/other.mp4");
  });

  it("plays nothing on a page that takes nothing from outside", () => {
    const closed = { externalResources: false, trackerManagement: false, chatActions: false };
    render(<RenderCapabilities.Provider value={closed}><Blocks blocks={readBlocks([clip])} /></RenderCapabilities.Provider>);
    expect(document.querySelector("img, a, button, iframe, video")).toBeNull();
    expect(screen.getByRole("note").textContent).toContain("Videos don't play on this page");
  });

  it("in Hermes Desktop plays YouTube through the app's own page", async () => {
    asDesktop({ getEmbedHostOrigin: () => Promise.resolve("http://127.0.0.1:5123") });
    draw(clip);
    await act(async () => { fireEvent.click(play()); });
    expect(player()?.getAttribute("src")).toBe("http://127.0.0.1:5123/youtube/aqz-KE-bpKQ?rel=0");
  });

  it("in a Desktop without that page, or when it fails, leads to YouTube instead", async () => {
    asDesktop({});
    draw(clip);
    expect(screen.getByRole("link", { name: "Watch The tide on YouTube" })).toBeTruthy();
    cleanup();
    asDesktop({ getEmbedHostOrigin: () => Promise.reject(new Error("no")) });
    draw(clip);
    await act(async () => { fireEvent.click(play()); });
    expect(player()).toBeNull();
    expect(screen.getByRole("link", { name: "Watch The tide on YouTube" })).toBeTruthy();
  });

  describe("whose player may not load", () => {
    const early = 9_000, late = 2_000;
    const hint = () => screen.queryByRole("link", { name: /Not loading\? Open it on/ });
    const say = (from: Window | null, data = "{}") => act(() => { window.dispatchEvent(new MessageEvent("message", { source: from, data })); });
    const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it.each([["YouTube", url], ["Vimeo", "https://vimeo.com/22439234"]])("leads to %s when the player says nothing", (site, address) => {
      draw({ ...clip, url: address });
      fireEvent.click(play());
      wait(early);
      expect(hint()).toBeNull();
      wait(late);
      expect(hint()?.textContent).toContain(site);
      // The player stays: it may only be slow. Once it speaks, the line under it is as it was.
      expect(player()).not.toBeNull();
      say((player() as HTMLIFrameElement).contentWindow);
      expect(hint()).toBeNull();
      expect(screen.getByRole("link", { name: new RegExp(`${site} · TED-Ed`) })).toBeTruthy();
    });

    it("says nothing of a player that spoke, and does not take another frame's word for it", () => {
      draw(clip);
      fireEvent.click(play());
      say(window);
      wait(early + late);
      expect(hint()).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Stop" }));
      expect(hint()).toBeNull();
      fireEvent.click(play());
      say((player() as HTMLIFrameElement).contentWindow);
      wait(early + late);
      expect(hint()).toBeNull();
    });

    it("asks YouTube's player to speak", () => {
      draw(clip);
      fireEvent.click(play());
      const frame = player() as HTMLIFrameElement;
      expect(new URL(frame.src).searchParams.get("enablejsapi")).toBe("1");
      const asked = vi.spyOn(frame.contentWindow!, "postMessage");
      wait(early);
      expect(asked).toHaveBeenCalledWith(expect.stringContaining('"listening"'), "*");
      const times = asked.mock.calls.length;
      say(frame.contentWindow);
      wait(early);
      expect(asked.mock.calls.length).toBe(times);
    });
  });

  it("tries a new poster after an old one failed", () => {
    const vimeo = { type: "video", url: "https://vimeo.com/1", poster: "https://i.vimeocdn.com/a.jpg" };
    const { rerender } = draw(vimeo);
    fireEvent.error(document.querySelector(".hb-video-picture")!);
    expect(document.querySelector(".hb-video-picture")).toBeNull();
    rerender(<Blocks blocks={readBlocks([{ ...vimeo, poster: "https://i.vimeocdn.com/b.jpg" }])} />);
    expect(document.querySelector(".hb-video-picture")?.getAttribute("src")).toContain("b.jpg");
  });

  it("starts a file where it is told, in place of where its link says", () => {
    draw({ type: "video", url: "https://x.example/tide.mp4#t=10", start: 30 });
    fireEvent.click(play());
    expect(player()?.getAttribute("src")).toBe("https://x.example/tide.mp4#t=30");
  });

  it("is left out, with a note, when its address is no video", () => {
    const { blocks, dropped } = readBlocksNoted([{ type: "video", url: "https://www.youtube.com/@NASA" }]);
    expect(blocks).toEqual([]);
    expect(dropped[0].why).toContain("video needs url");
  });

  it("draws only a picture Vimeo keeps, and keeps an odd shape or start out", () => {
    const [read] = readBlocks([{ type: "video", url: "https://vimeo.com/1", poster: "https://evil.example/p.jpg", ratio: 40, start: -3 }]) as any[];
    expect(read.poster).toBeUndefined();
    expect(read.ratio).toBeCloseTo(16 / 9);
    expect(read.start).toBeUndefined();
  });
});

describe("a video on a slide", () => {
  const story = { type: "story", title: "Tides", slides: [{ title: "A", children: [file] }, { title: "B", text: "Words." }, { title: "C", text: "More." }] };

  it("stops when its slide is left", () => {
    const { container } = draw(story);
    fireEvent.keyDown(container.querySelector(".hb-story-track")!, { key: "ArrowRight" });
    fireEvent.click(container.querySelector("[data-on=true] .hb-video-cover")!);
    expect(player(container)).not.toBeNull();
    // From the Stop button, which has the keys: a clicker still turns the slide.
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(player(container)).toBeNull();
  });

  it("leaves the arrow keys to a file's own player", () => {
    const { container } = draw(story);
    fireEvent.keyDown(container.querySelector(".hb-story-track")!, { key: "ArrowRight" });
    fireEvent.click(container.querySelector("[data-on=true] .hb-video-cover")!);
    fireEvent.keyDown(player(container)!, { key: "ArrowRight" });
    expect(player(container)).not.toBeNull();
  });

  it("ends the story's own playing, so the slide waits for it", () => {
    draw(story);
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const show = document.querySelector(".hb-story-show") as HTMLElement;
    fireEvent.keyDown(show, { key: "PageDown" });
    fireEvent.click(Array.from(show.querySelectorAll("button")).find((b) => b.textContent === "Play")!);
    expect(show.querySelector(".hb-story")?.getAttribute("data-playing")).toBe("true");
    fireEvent.click(show.querySelector("[data-on=true] .hb-video-cover")!);
    expect(show.querySelector(".hb-story")?.getAttribute("data-playing")).toBe("false");
    expect(player(show)).not.toBeNull();
  });

  it("holds the slide when the story is played while a video on it plays", () => {
    vi.useFakeTimers();
    try {
      draw(story);
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      const show = document.querySelector(".hb-story-show") as HTMLElement;
      const at = () => show.querySelector(".hb-story")?.getAttribute("data-at");
      fireEvent.keyDown(show, { key: "PageDown" });
      const before = at();
      fireEvent.click(show.querySelector("[data-on=true] .hb-video-cover")!);
      fireEvent.click(Array.from(show.querySelectorAll("button")).find((b) => b.textContent === "Play")!);
      act(() => { vi.advanceTimersByTime(120000); });
      expect(at()).toBe(before);
      expect(player(show)).not.toBeNull();
      fireEvent.click(Array.from(show.querySelectorAll("button")).find((b) => b.textContent === "Stop")!);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(at()).not.toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets the story go on once a file has played to its end", () => {
    vi.useFakeTimers();
    try {
      draw(story);
      fireEvent.click(screen.getByRole("button", { name: "Present" }));
      const show = document.querySelector(".hb-story-show") as HTMLElement;
      const at = () => show.querySelector(".hb-story")?.getAttribute("data-at");
      fireEvent.keyDown(show, { key: "PageDown" });
      const before = at();
      fireEvent.click(show.querySelector("[data-on=true] .hb-video-cover")!);
      fireEvent.click(Array.from(show.querySelectorAll("button")).find((b) => b.textContent === "Play")!);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(at()).toBe(before);
      fireEvent.ended(player(show)!);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(at()).not.toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it("can take the whole screen and give it back without ending the presentation", async () => {
    const page = document.documentElement as any;
    let screenOf: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { get: () => screenOf, configurable: true });
    const exit = vi.fn(() => { screenOf = null; return Promise.resolve(); });
    (document as any).exitFullscreen = exit;
    page.requestFullscreen = () => { screenOf = page; return Promise.resolve(); };
    const changed = () => act(() => { document.dispatchEvent(new Event("fullscreenchange")); });
    try {
      draw(story);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Present" })); });
      const show = document.querySelector(".hb-story-show") as HTMLElement;
      fireEvent.keyDown(show, { key: "PageDown" });
      fireEvent.click(show.querySelector("[data-on=true] .hb-video-cover")!);
      screenOf = player(show);
      changed();
      // Escape heard by the dialog: the video gives the screen back, the show stays.
      fireEvent(show, new Event("cancel", { cancelable: true }));
      expect(exit).toHaveBeenCalledTimes(1);
      changed();
      expect(document.querySelector(".hb-story-show")).not.toBeNull();
      expect(player(show)).not.toBeNull();
      fireEvent(show, new Event("cancel", { cancelable: true }));
      expect(document.querySelector(".hb-story-show")).toBeNull();
    } finally {
      delete page.requestFullscreen;
      delete (document as any).exitFullscreen;
      delete (document as any).fullscreenElement;
    }
  });
});
