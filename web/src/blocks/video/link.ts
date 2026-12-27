// What a video's address plays. The check asks the same before a board is stored (blocks/video.py video_at).

/** youtube, vimeo: the site's own player, by the video's `id` there (`key`: an unlisted Vimeo video's). file: the
 *  browser's player. `page`: where the same video is opened on its own. `start`: seconds, when the address says. */
export type VideoLink =
  | { site: "youtube"; id: string; page: string; start?: number; upright?: true }
  | { site: "vimeo"; id: string; key?: string; page: string; start?: number }
  | { site: "file"; page: string; start?: number };

export const SITE_NAMES = { youtube: "YouTube", vimeo: "Vimeo", file: "the video" } as const;

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"];
const YOUTUBE_PATHS = ["embed", "shorts", "live", "v"];
const FILE = /\.(mp4|m4v|webm|mov|ogv)$/i;

/** A time as an address writes it, in seconds:  "90" → 90;  "90s" → 90;  "1m30s" → 90;  "soon", null → undefined */
export function secondsOf(written: string | null): number | undefined {
  const found = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(written ?? "");
  if (!found || !found[0]) return undefined;
  const seconds = Number(found[1] ?? 0) * 3600 + Number(found[2] ?? 0) * 60 + Number(found[3] ?? 0);
  return seconds > 0 ? seconds : undefined;
}

/**
 * What an address plays, or null when it is no video.
 *   "https://youtu.be/aqz-KE-bpKQ?t=30" → {site: "youtube", id: "aqz-KE-bpKQ", start: 30, page: "https://www.youtube.com/watch?v=aqz-KE-bpKQ"}
 *   "https://www.youtube.com/shorts/aqz-KE-bpKQ" → the same, upright
 *   "https://vimeo.com/76979871/8272103f6e" → {site: "vimeo", id: "76979871", key: "8272103f6e", ...}
 *   "https://x.org/tide.mp4" → {site: "file", page: "https://x.org/tide.mp4"}
 *   "https://www.youtube.com/@NASA", "http://x.org/tide.mp4", "javascript:..." → null
 */
export function videoAt(written: unknown): VideoLink | null {
  if (typeof written !== "string") return null;
  let url: URL;
  try {
    url = new URL(written.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  const start = secondsOf(url.searchParams.get("t") ?? url.searchParams.get("start"));
  const from = start === undefined ? {} : { start };
  if (host === "youtu.be" || YOUTUBE_HOSTS.includes(host)) {
    let id = "";
    if (host === "youtu.be") id = path[0] ?? "";
    else if (path[0] === "watch") id = url.searchParams.get("v") ?? "";
    else if (YOUTUBE_PATHS.includes(path[0])) id = path[1] ?? "";
    if (!YOUTUBE_ID.test(id)) return null;
    const upright = path[0] === "shorts" ? { upright: true as const } : {};
    return { site: "youtube", id, page: `https://www.youtube.com/watch?v=${id}`, ...from, ...upright };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const at = path.findIndex((piece) => /^\d+$/.test(piece));
    if (at < 0) return null;
    const key = path[at + 1] ?? url.searchParams.get("h") ?? "";
    const id = path[at];
    if (/^[0-9a-f]+$/.test(key)) return { site: "vimeo", id, key, page: `https://vimeo.com/${id}/${key}`, ...from };
    return { site: "vimeo", id, page: `https://vimeo.com/${id}`, ...from };
  }
  if (FILE.test(url.pathname)) return { site: "file", page: url.href, ...from };
  return null;
}

/** The address of the player to put in the page. YouTube plays only for a page with a web address of its own: `origin`
 *  is this page's; `host` is, in Hermes Desktop (whose page is a file), the small local page the app keeps to hold
 *  YouTube's player (electron/embed-host.ts there), which takes the video's id and where to start.
 *    (a YouTube video, {origin: "https://chat.example"}) → "https://www.youtube-nocookie.com/embed/<id>?autoplay=1&...&origin=..."
 *      (enablejsapi: it answers when it is asked whether it is there, listen.ts)
 *    (the same, {host: "http://127.0.0.1:5123"}) → "http://127.0.0.1:5123/youtube/<id>?rel=0"
 *    (a Vimeo video, {}) → "https://player.vimeo.com/video/<id>?autoplay=1&dnt=1" */
export function playerAt(video: VideoLink, start: number | undefined, at: { origin?: string; host?: string }): string {
  if (video.site === "file") return start ? `${video.page.split("#")[0]}#t=${start}` : video.page;
  if (video.site === "vimeo") {
    const asked = new URLSearchParams({ autoplay: "1", dnt: "1" });
    if (video.key) asked.set("h", video.key);
    return `https://player.vimeo.com/video/${video.id}?${asked}${start ? `#t=${start}s` : ""}`;
  }
  const asked = new URLSearchParams({ rel: "0" });
  if (start) asked.set("start", String(start));
  if (at.host) return `${at.host}/youtube/${video.id}?${asked}`;
  asked.set("autoplay", "1");
  asked.set("playsinline", "1");
  asked.set("enablejsapi", "1");
  if (at.origin) asked.set("origin", at.origin);
  return `https://www.youtube-nocookie.com/embed/${video.id}?${asked}`;
}

/** The pictures a cover may show, best first. YouTube keeps a video's own under its id, the large one not for all.
 *    a YouTube video → its 1280px picture, then its 480px one;  a Vimeo video → the one the board was stored with */
export function picturesOf(video: VideoLink, poster?: string): string[] {
  if (video.site === "youtube") return ["maxresdefault", "hqdefault"].map((size) => `https://i.ytimg.com/vi/${video.id}/${size}.jpg`);
  if (video.site === "vimeo" && poster) return [poster];
  return [];
}
