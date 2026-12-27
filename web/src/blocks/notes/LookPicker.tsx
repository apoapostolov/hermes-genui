// The small button under a note that changes its look (looks.ts), and the row of looks it opens. The row stays open
// while the reader tries them; Escape, a tap anywhere else or the button again closes it.
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { CLOTHS, FAMILIES, familyOf, type Look } from "./looks";

export function LookPicker({ look, pick }: { look: Look; pick: (look: Look) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  const family = familyOf(look);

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
    // The key closes the row only, not a sheet or a full-screen page the note is shown in.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div className="hb-notes-looks" ref={box} onKeyDown={onKey}>
      <button type="button" className="hb-notes-look-button" ref={button} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
        </svg>
        Look
      </button>
      {open && (
        <div className="hb-notes-look-row" id={id} role="group" aria-label="Look of this note">
          <div className="hb-notes-look-choices">
            {FAMILIES.map((choice) => (
              <button key={choice.family} type="button" className="hb-notes-look-choice" aria-pressed={choice.family === family}
                onClick={() => { if (choice.family !== family) pick(choice.family); }}>
                <span className="hb-notes-look-swatch" data-swatch={choice.family} aria-hidden="true">Aa</span>
                {choice.name}
              </button>
            ))}
          </div>
          {family === "cloth" && (
            <div className="hb-notes-look-cloths">
              {CLOTHS.map((cloth) => (
                <button key={cloth.look} type="button" className="hb-notes-look-cloth" data-swatch={cloth.look}
                  aria-label={cloth.name} aria-pressed={cloth.look === look} onClick={() => pick(cloth.look)} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
