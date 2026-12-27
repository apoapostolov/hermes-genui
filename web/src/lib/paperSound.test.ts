import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A made-up player: it starts asleep, as a browser's does, and says how many sounds were started on it.
let made: FakeContext[];
let mayWake: boolean;
class FakeContext {
  state = "suspended";
  sampleRate = 8000;
  currentTime = 0;
  destination = {};
  played = 0;
  constructor() { made.push(this); }
  createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  part() {
    const part = { type: "", Q: { value: 0 }, gain: { value: 0 }, frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: (next: unknown) => next };
    return part;
  }
  createBiquadFilter() { return this.part(); }
  createGain() { return this.part(); }
  createBufferSource() { return { ...this.part(), buffer: null, start: () => { this.played += 1; } }; }
  async resume() { if (mayWake) this.state = "running"; }
  async close() { this.state = "closed"; }
}

let active: boolean;
let hidden: boolean;
let sound: typeof import("./paperSound");
const settled = () => new Promise((done) => setTimeout(done, 0));

beforeEach(async () => {
  made = [];
  mayWake = true;
  active = true;
  hidden = false;
  vi.resetModules();
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("window", { AudioContext: FakeContext });
  vi.stubGlobal("navigator", { userActivation: { get isActive() { return active; } } });
  const page = new EventTarget();
  Object.defineProperty(page, "visibilityState", { get: () => (hidden ? "hidden" : "visible") });
  vi.stubGlobal("document", page);
  sound = await import("./paperSound");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the sound of a page", () => {
  it("plays once for each page turned", async () => {
    sound.pageRustle();
    await settled();
    sound.pageRustle();
    expect(made).toHaveLength(1);
    expect(made[0].played).toBe(2);
  });

  it("of a swipe plays as the finger lifts, when a sound may not start before that", async () => {
    active = false;
    sound.pageRustle();
    await settled();
    expect(made).toHaveLength(0);
    active = true;
    sound.fingerLifted();
    await settled();
    expect(made[0].played).toBe(1);
    sound.fingerLifted();  // a finger that turned no page makes no sound
    await settled();
    expect(made[0].played).toBe(1);
  });

  it("is dropped when it would come late", async () => {
    active = false;
    sound.pageRustle();
    const later = performance.now() + 1000;
    vi.spyOn(performance, "now").mockReturnValue(later);
    active = true;
    sound.fingerLifted();
    await settled();
    expect(made).toHaveLength(0);
  });

  it("comes back after a call took the sound away", async () => {
    sound.pageRustle();
    await settled();
    made[0].state = "interrupted";
    sound.pageRustle();
    await settled();
    expect(made[0].played).toBe(2);
  });

  it("gets a new player after the app was in the background, where a phone stops the old one", async () => {
    sound.pageRustle();
    await settled();
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(made[0].state).toBe("closed");
    hidden = false;
    sound.pageRustle();
    await settled();
    expect(made).toHaveLength(2);
    expect(made[1].played).toBe(1);
  });

  it("stays quiet where the browser refuses it", async () => {
    mayWake = false;
    sound.pageRustle();
    await settled();
    expect(made[0].played).toBe(0);
  });
});
