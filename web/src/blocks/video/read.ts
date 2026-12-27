import { clean, cutAtWord, firstText, num, str, type Trail } from "../../core/fields";
import { videoAt, type VideoLink } from "./link";

/** `name` and `by` are what the site itself calls the video and whose it is; `ratio` is its width over its height. */
export type VideoBlock = {
  type: "video"; video: VideoLink; title?: string; caption?: string; name?: string; by?: string; poster?: string;
  ratio: number; start?: number;
};

const WIDE = 16 / 9, UPRIGHT = 9 / 16;
/** Vimeo's own pictures: the only `poster` that is drawn (tools/videos.py puts it there). */
const VIMEO_PICTURES = "https://i.vimeocdn.com/";

/**
 * video: one video, by its address (`url`, also `src`, `link`): YouTube, Vimeo or a file (link.ts).
 *   {type: "video", url: "https://youtu.be/aqz-KE-bpKQ?t=30", title: "Big Buck Bunny"}
 *   → {type: "video", video: {site: "youtube", id: "aqz-KE-bpKQ", ...}, title: "Big Buck Bunny", ratio: 1.78, start: 30}
 * Dropped (noted): an address that is no video.
 */
export function readVideo(raw: any, here: Trail): VideoBlock | null {
  const video = videoAt(firstText([raw.url, raw.src, raw.link], Infinity));
  if (!video) return here.drop("video needs url: a YouTube or Vimeo video, or an https .mp4 or .webm file");
  let ratio = num(raw.ratio) ?? 0;
  if (!(ratio >= 0.4 && ratio <= 2.6)) ratio = video.site === "youtube" && video.upright ? UPRIGHT : WIDE;
  let start = num(raw.start) ?? video.start;
  if (start !== undefined && !(start > 0 && start < 86400)) start = undefined;
  const longCaption = str(raw.caption, 2000);
  const poster = str(raw.poster, 500);
  return clean({
    type: "video" as const, video, title: str(raw.title, 100), caption: longCaption && cutAtWord(longCaption, 240),
    name: str(raw.name, 100), by: str(raw.by, 60), poster: poster?.startsWith(VIMEO_PICTURES) ? poster : undefined,
    ratio, start: start && Math.floor(start),
  });
}
