import type { AlertNote, AlertSoundId } from "@/types";
import { ALERT_SOUNDS_BY_ID } from "@/data/sounds";

type AudioContextConstructor = new () => AudioContext;

/** How long the browser may hesitate to play a sound before it is no longer wanted. */
const MAX_UNLOCK_MS = 1_000;

let sharedAudioContext: AudioContext | null = null;
let activePreviewGain: GainNode | null = null;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== "closed") {
    return sharedAudioContext;
  }
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedAudioContext = new Ctor();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Unlocks audio while a tap or key press is being handled. Phones refuse to play
 * the end-of-timer chime from a context that was first created minutes later.
 */
export function primeAlertAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (ctx?.state === "suspended" && typeof ctx.resume === "function") {
    void ctx.resume().catch(() => {});
  }
}

/**
 * The same with the next tap or key press, whatever it is for: a timer that was started
 * on another device should ring here as well.
 */
export function primeAlertAudioOnNextTap(): void {
  if (typeof document === "undefined") return;
  if (sharedAudioContext?.state === "running") return;
  for (const type of ["click", "keydown"]) {
    document.addEventListener(type, primeAlertAudio, { once: true, capture: true });
  }
}

const isLocked = (ctx: AudioContext): boolean => ctx.state === "suspended";

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.ceil(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    channel[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function scheduleAlertNote(
  ctx: AudioContext,
  destination: AudioNode,
  note: AlertNote,
  baseTime: number
): void {
  const startTime = baseTime + Math.max(0, note.startSec);
  const duration = Math.max(0.03, note.durationSec);
  const endTime = startTime + duration;
  const attack = Math.min(note.attackSec ?? 0.01, duration * 0.45);
  const release = Math.min(note.releaseSec ?? duration * 0.7, duration - attack);
  const peakGain = Math.max(0.001, Math.min(1, note.gain));

  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.0001, startTime);
  envGain.gain.linearRampToValueAtTime(peakGain, startTime + attack);

  const releaseStart = Math.max(startTime + attack, endTime - release);
  if (releaseStart > startTime + attack) {
    envGain.gain.setValueAtTime(peakGain, releaseStart);
  }
  envGain.gain.exponentialRampToValueAtTime(0.0001, endTime);
  envGain.connect(destination);

  let targetNode: AudioNode = envGain;

  if (note.waveform === "noise") {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(note.filterFreq ?? note.frequency, startTime);
    filter.Q.setValueAtTime(1.4, startTime);
    filter.connect(envGain);

    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx, duration + 0.05);
    source.connect(filter);
    source.onended = () => {
      try {
        source.disconnect();
        filter.disconnect();
        envGain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };
    source.start(startTime);
    source.stop(endTime + 0.02);
    return;
  }

  if (typeof note.filterFreq === "number" && note.filterFreq > 0) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(note.filterFreq, startTime);
    filter.connect(envGain);
    targetNode = filter;
  }

  const osc = ctx.createOscillator();
  osc.type = note.waveform;
  osc.frequency.setValueAtTime(note.frequency, startTime);
  osc.connect(targetNode);
  osc.onended = () => {
    try {
      osc.disconnect();
      if (targetNode !== envGain) {
        targetNode.disconnect();
      }
      envGain.disconnect();
    } catch {
      // Ignore already-disconnected nodes
    }
  };
  osc.start(startTime);
  osc.stop(endTime + 0.02);
}

/**
 * Plays any of the 12 clean-room synthesized ALERT_SOUNDS at `volume` (0..1).
 */
export async function playAlertSound(
  soundId: AlertSoundId,
  volume = 0.75,
  options?: { isPreview?: boolean }
): Promise<boolean> {
  if (soundId === "none") return false;
  const clampedVol = Math.max(0, Math.min(1, volume));
  if (clampedVol <= 0) return false;

  const spec = ALERT_SOUNDS_BY_ID[soundId];
  if (!spec || spec.notes.length === 0) return false;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (isLocked(ctx) && typeof ctx.resume === "function") {
      await Promise.race([
        ctx.resume(),
        new Promise((resolve) => setTimeout(resolve, MAX_UNLOCK_MS)),
      ]);
      // Otherwise it would ring at the first click on this page, maybe hours later
      if (isLocked(ctx)) return false;
    }
  } catch {
    // Autoplay policy may block before user gesture
    return false;
  }

  const now = ctx.currentTime + 0.015;

  // Fade out any overlapping preview so rapid clicks in Settings never stack harshly
  if (options?.isPreview && activePreviewGain) {
    try {
      const prev = activePreviewGain;
      prev.gain.cancelScheduledValues(ctx.currentTime);
      prev.gain.setValueAtTime(prev.gain.value, ctx.currentTime);
      prev.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.05);
    } catch {
      // Ignore fade-out failure
    }
    activePreviewGain = null;
  }

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(clampedVol, now);
  masterGain.connect(ctx.destination);

  if (options?.isPreview) {
    activePreviewGain = masterGain;
  }

  for (const note of spec.notes) {
    scheduleAlertNote(ctx, masterGain, note, now);
  }

  return true;
}

/**
 * Previews an alert chime from Settings, interrupting any prior preview cleanly.
 */
export function previewAlertSound(
  soundId: AlertSoundId,
  volume = 0.75
): Promise<boolean> {
  return playAlertSound(soundId, volume, { isPreview: true });
}

/**
 * Requests browser Notification API permission cleanly when supported.
 */
export async function requestNotificationPermission(): Promise<
  NotificationPermission | "unsupported"
> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

async function showViaServiceWorker(
  title: string,
  details: NotificationOptions
): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, details);
  } catch {
    // Notifications are best effort; the in-app banner and chime still fire
  }
}

/**
 * Dispatches a Web Notification when permission has been granted.
 */
export function sendTimerNotification(
  title: string,
  body: string,
  options?: { tag?: string }
): Notification | null {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return null;
  }
  if (Notification.permission !== "granted") {
    return null;
  }
  const details = {
    body,
    tag: options?.tag ?? "justfocus-timer",
    silent: false,
  };
  try {
    return new Notification(title, details);
  } catch {
    // Android only allows notifications through a service worker
    void showViaServiceWorker(title, details);
    return null;
  }
}

/**
 * Closes and resets the shared AudioContext (useful in tests / teardown).
 */
export function disposeAlertAudioContext(): void {
  activePreviewGain = null;
  if (sharedAudioContext) {
    const ctx = sharedAudioContext;
    sharedAudioContext = null;
    if (typeof ctx.close === "function" && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
  }
}
