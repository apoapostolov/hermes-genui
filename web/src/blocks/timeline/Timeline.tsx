// A plan, day by day: times down the left, a dot or icon on a line, then each stop's title, place and note.
// A stop with details (`info`) has an ⓘ after its title; tapping the stop anywhere opens them, and they open under it.
// (The ⓘ is the keyboard way in; the tap on the stop is a convenience for a pointer.)
import { useInfo } from "../../core/info/useInfo";
import type { Stop, TimelineBlock } from "./read";
import { Icon } from "../../lib/Icon";

export function Timeline({ title, groups }: TimelineBlock) {
  return (
    <div className="hb-card hb-timeline" data-times={groups.some((g) => g.items.some((s) => /[^\s]{7}/.test(s.time ?? ""))) ? "words" : undefined}>
      {title && <div className="hb-card-title">{title}</div>}
      {groups.map((g, gi) => (
        <div key={gi} className="hb-timeline-group">
          {g.label && <span className="hb-chip hb-chip-soft">{g.label}</span>}
          {g.items.map((s, k) => (
            <TimelineStop key={k} stop={s} last={k === g.items.length - 1} id={`groups.${gi}.items.${k}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

// `id` is the stop's index path, e.g. "groups.0.items.2" (useInfo puts the block's slot in front).
function TimelineStop({ stop: s, last, id }: { stop: Stop; last: boolean; id: string }) {
  const details = useInfo({
    info: s.info, title: s.infoTitle ?? s.title, meta: [s.time, s.place].filter(Boolean).join(" · ") || undefined, id,
  });
  const stop = (
    <div className={details.has ? "hb-stop hb-stop-open" : "hb-stop"} onClick={details.has ? details.open : undefined}>
      <span className="hb-stop-time">{s.time ?? ""}</span>
      <span className="hb-stop-rail">
        <span className="hb-stop-dot">{s.icon ? <Icon name={s.icon} size={12} stroke={2.4} /> : <span className="hb-stop-pip" />}</span>
        {!last && <span className="hb-stop-line" />}
      </span>
      <div className={last ? "hb-stop-body" : "hb-stop-body hb-stop-body-gap"}>
        <div className="hb-stop-title">{s.title}{details.mark}</div>
        {s.place && <div className="hb-stop-place"><Icon name="pin" size={12} stroke={2.2} />{s.place}</div>}
        {s.note && <div className="hb-stop-note">{s.note}</div>}
      </div>
    </div>
  );
  // The peek sits outside the stop, so a tap inside the details never counts as a tap on the stop. (Always a
  // fragment, so opening the details never remounts the stop and its ⓘ.)
  return <>{stop}{details.peek}</>;
}
