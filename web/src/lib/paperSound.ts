// The sound of a page turning: a short, soft rustle and the page landing, made here (filtered noise) so there is no
// sound file to ship. It plays only when the reader turns a page themselves; a browser that will not play it, or a
// phone on silent, simply stays quiet.
//
// A phone lets a sound start only in a tap or once a finger has lifted, and takes it away again when the app goes to
// the background. So a page swiped over a moment before the sound is allowed plays as the finger lifts (fingerLifted),
// and the player is thrown away with the background and made anew at the next page.

const LASTS = 0.34;     // seconds: the rustle, and the page landing at its end
const LANDS = 0.7;      // where in it the page lands, 0..1
const GRAIN = 0.004;    // seconds: paper crackles in grains about this long
const LOUDNESS = 0.6;   // of full volume. The noise is thin, so this is soft: about -24 dB, a phone speaker's quiet sound
const LATE_MS = 300;    // a sound this long after its page is worse than none

type Speaker = { context: AudioContext; rustle: AudioBuffer };
let speaker: Speaker | null = null;
/** When a page asked for its sound and has not had it yet (performance.now()); null: none is waiting. */
let asked: number | null = null;

/** The noise of one page: hiss that swells and dies away, broken into grains as paper crackles, then a short soft pat
 *  as the page lands. It starts and ends at nothing, so there is no click. */
function rustleOf(context: AudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * LASTS);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  const grainLength = Math.max(1, Math.floor(context.sampleRate * GRAIN));
  let grain = 0.5;
  let nextGrain = 0.5;
  for (let i = 0; i < length; i++) {
    const inGrain = (i % grainLength) / grainLength;
    if (inGrain === 0) {
      grain = nextGrain;
      nextGrain = 0.25 + 0.75 * Math.random() ** 2;
    }
    const through = i / length;
    const swell = Math.min(1, through / 0.2) * (1 - through) ** 1.5 * (grain + (nextGrain - grain) * inGrain);
    let pat = 0;
    if (through > LANDS) pat = 0.4 * Math.min(1, (through - LANDS) / 0.02) * (1 - (through - LANDS) / (1 - LANDS)) ** 4;
    samples[i] = (Math.random() * 2 - 1) * (swell + pat);
  }
  return buffer;
}

/** Whether the browser will let a sound start now: it does only while the reader is acting on the page.
 *    during a tap, a key press, or a finger lifting → true;  a trackpad's sideways push (no "gesture" to a browser) → false
 *    a browser that cannot say → true (it is tried, and stays quiet if refused) */
function mayStartSound(): boolean {
  const activation = (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation;
  if (!activation) return true;
  return activation.isActive;
}

/** The player, made at the first page that may sound. In the background a phone stops it for good (it can come back
 *  saying it runs, and be silent), so it is closed there and the next page makes a new one. */
function speakerNow(): Speaker | null {
  if (speaker) return speaker;
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return null;
  const context = new Context();
  speaker = { context, rustle: rustleOf(context) };
  const away = () => {
    if (document.visibilityState !== "hidden") return;
    document.removeEventListener("visibilitychange", away);
    speaker = null;
    context.close().catch(() => {});
  };
  document.addEventListener("visibilitychange", away);
  return speaker;
}

function play({ context, rustle }: Speaker): void {
  const source = context.createBufferSource();
  source.buffer = rustle;
  // Paper is all high hiss: the low rumble is taken out, and the tone slides up as the page comes over.
  const tone = context.createBiquadFilter();
  tone.type = "bandpass";
  tone.Q.value = 0.6;
  tone.frequency.setValueAtTime(1600, context.currentTime);
  tone.frequency.linearRampToValueAtTime(3800, context.currentTime + LASTS * LANDS);
  const volume = context.createGain();
  volume.gain.value = LOUDNESS;
  source.connect(tone).connect(volume).connect(context.destination);
  source.start();
}

/** Plays the page that is waiting for its sound, if it may be heard now and is not late. */
function playAsked(): void {
  if (asked === null) return;
  if (performance.now() - asked > LATE_MS) {
    asked = null;
    return;
  }
  const running = speaker !== null && speaker.context.state === "running";
  if (!running && !mayStartSound()) return;
  const now = speakerNow();
  if (!now) return;
  if (now.context.state === "running") {
    asked = null;
    play(now);
    return;
  }
  // "suspended" at first, and an iPhone's own "interrupted" after a call: both are woken the same way.
  now.context.resume().then(() => {
    if (now.context.state === "running") playAsked();
  }).catch(() => {});
}

/** Plays one page-turn rustle. Never throws: sound is a nicety. */
export function pageRustle(): void {
  try {
    if (typeof window === "undefined") return;
    asked = performance.now();
    playAsked();
  } catch {
    /* no sound */
  }
}

/** Tells the sound that a finger has left the page (touchend): on a phone this is the first moment of a swipe in which
 *  a sound may start, just after the swipe itself has turned the page. */
export function fingerLifted(): void {
  try {
    playAsked();
  } catch {
    /* no sound */
  }
}
