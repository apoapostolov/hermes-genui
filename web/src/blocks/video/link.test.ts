import { describe, expect, it } from "vitest";
import { picturesOf, playerAt, secondsOf, videoAt, type VideoLink } from "./link";

const ID = "aqz-KE-bpKQ";
const page = `https://www.youtube.com/watch?v=${ID}`;

describe("what an address plays", () => {
  it("reads YouTube however its address is written", () => {
    for (const written of [page, `${page}&list=PL1`, ` https://youtu.be/${ID} `, `https://m.youtube.com/live/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`]) {
      expect(videoAt(written)).toEqual({ site: "youtube", id: ID, page });
    }
    expect(videoAt(`https://youtu.be/${ID}?t=1m30s`)).toEqual({ site: "youtube", id: ID, page, start: 90 });
    expect(videoAt(`https://www.youtube.com/shorts/${ID}`)).toEqual({ site: "youtube", id: ID, page, upright: true });
  });

  it("reads Vimeo, an unlisted video with its key, and a file", () => {
    expect(videoAt("https://vimeo.com/channels/staff/76979871")).toEqual({ site: "vimeo", id: "76979871", page: "https://vimeo.com/76979871" });
    const unlisted = { site: "vimeo", id: "76979871", key: "8272103f6e", page: "https://vimeo.com/76979871/8272103f6e" };
    expect(videoAt("https://vimeo.com/76979871/8272103f6e")).toEqual(unlisted);
    expect(videoAt("https://player.vimeo.com/video/76979871?h=8272103f6e")).toEqual(unlisted);
    expect(videoAt("https://x.org/a/tide.MP4?k=1")).toEqual({ site: "file", page: "https://x.org/a/tide.MP4?k=1" });
  });

  it("takes nothing else", () => {
    for (const written of ["https://www.youtube.com/@NASA", "https://www.youtube.com/watch?v=short", `http://youtu.be/${ID}`,
      `https://youtube.com.evil.org/watch?v=${ID}`, "https://vimeo.com/staff", "https://x.org/page", "javascript:alert(1)//.mp4", "file:///a.mp4", "", null, 7]) {
      expect(videoAt(written)).toBeNull();
    }
  });

  it("reads a time as an address writes it", () => {
    expect(["90", "90s", "1m30s", "1h", "soon", "", null].map(secondsOf)).toEqual([90, 90, 90, 3600, undefined, undefined, undefined]);
  });
});

describe("the player's address", () => {
  const youtube = videoAt(page) as VideoLink;
  it("is YouTube's own, for a page with a web address", () => {
    expect(playerAt(youtube, 30, { origin: "https://chat.example" })).toBe(
      `https://www.youtube-nocookie.com/embed/${ID}?rel=0&start=30&autoplay=1&playsinline=1&enablejsapi=1&origin=https%3A%2F%2Fchat.example`);
  });
  it("is the app's small page for it in Hermes Desktop", () => {
    expect(playerAt(youtube, 30, { host: "http://127.0.0.1:5123" })).toBe(`http://127.0.0.1:5123/youtube/${ID}?rel=0&start=30`);
  });
  it("carries an unlisted Vimeo video's key, and where a file starts", () => {
    expect(playerAt(videoAt("https://vimeo.com/76979871/8272103f6e")!, 5, {})).toBe("https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=8272103f6e#t=5s");
    expect(playerAt(videoAt("https://x.org/a.mp4")!, 5, {})).toBe("https://x.org/a.mp4#t=5");
  });
  it("has pictures for YouTube by its id, for Vimeo the stored one, for a file none", () => {
    expect(picturesOf(youtube)[0]).toBe(`https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`);
    expect(picturesOf(videoAt("https://vimeo.com/1")!, "https://i.vimeocdn.com/a.jpg")).toEqual(["https://i.vimeocdn.com/a.jpg"]);
    expect(picturesOf(videoAt("https://x.org/a.mp4")!, "https://i.vimeocdn.com/a.jpg")).toEqual([]);
  });
});
