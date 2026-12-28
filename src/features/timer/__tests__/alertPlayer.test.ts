import { afterEach, beforeEach, expect, it, vi } from "vitest";

type AlertPlayer = typeof import("../alertPlayer");
let player: AlertPlayer;
let allowSound: () => void;
const started = vi.fn();

/** Like a browser that keeps a page silent until somebody taps on it. */
class BlockedAudioContext {
  state = "suspended";
  currentTime = 0;
  sampleRate = 44_100;
  destination = {};
  private isAllowed = new Promise<void>((resolve) => {
    allowSound = () => {
      this.state = "running";
      resolve();
    };
  });
  resume = () => this.isAllowed;
  private node = () => {
    const param = new Proxy({}, { get: () => () => {}, set: () => true });
    return {
      gain: param, frequency: param, detune: param, Q: param, playbackRate: param,
      connect: () => {}, disconnect: () => {}, stop: () => {},
      start: started,
    };
  };
  createGain = this.node;
  createOscillator = this.node;
  createBiquadFilter = this.node;
  createBufferSource = this.node;
  createBuffer = () => ({ getChannelData: () => new Float32Array(8) });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("AudioContext", BlockedAudioContext);
  vi.resetModules();
  player = await import("../alertPlayer");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  started.mockClear();
});

it("does not make up for a missed sound when the page is first clicked much later", async () => {
  const played = player.playAlertSound("sparkle", 0.5);
  await vi.advanceTimersByTimeAsync(5_000);
  allowSound();
  expect(await played).toBe(false);
  expect(started).not.toHaveBeenCalled();
});

it("rings on a page that was tapped after it began to show another device's timer", async () => {
  player.primeAlertAudioOnNextTap();
  document.body.click();
  allowSound();
  expect(await player.playAlertSound("sparkle", 0.5)).toBe(true);
  expect(started).toHaveBeenCalled();
});
