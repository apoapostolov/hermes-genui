// The small button under a story that changes its theme (themes.ts), and the row of themes it opens. The row stays open
// while the reader tries them; Escape, a tap anywhere else or the button again closes it.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { THEMES, type Theme } from "./themes";

export function ThemePicker({ theme, pick }: { theme: Theme; pick: (theme: Theme) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKey(event: KeyboardEvent) {
    if (event.key !== "Escape" || !open) return;
    // The key closes the row only, not the full screen the story is shown on.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div className="hb-story-themes" ref={box} onKeyDown={onKey}>
      <button type="button" className="hb-story-present" ref={button} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>Theme</button>
      {open && (
        <div className="hb-story-theme-row" id={id} role="group" aria-label="Theme of this story">
          {THEMES.map((choice) => (
            <button key={choice.theme} type="button" className="hb-story-theme" aria-pressed={choice.theme === theme}
              onClick={() => pick(choice.theme)}>
              <span className="hb-story-swatch" data-swatch={choice.theme} aria-hidden="true">Aa</span>
              {choice.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
