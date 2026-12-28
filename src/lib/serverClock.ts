/** Clocks that set themselves are closer to the server than this. */
const TRUSTED_SKEW_MS = 2_000;
const MAX_SAMPLES = 10;

/** Device clock minus server clock, as seen by the latest responses. */
let samples: readonly number[] = [];

/**
 * Learns from a response's `Date` header how far this device's clock is off. Travel time
 * and the header's whole seconds only ever add to the difference, so the smallest one
 * is the most accurate.
 */
export function noteServerTime(dateHeader: string | null, now = Date.now()): void {
  const serverNow = Date.parse(dateHeader ?? "");
  if (Number.isNaN(serverNow)) return;
  samples = [...samples, now - serverNow].slice(-MAX_SAMPLES);
}

function getSkewMs(): number {
  if (samples.length === 0) return 0;
  const skewMs = Math.min(...samples);
  return Math.abs(skewMs) < TRUSTED_SKEW_MS ? 0 : skewMs;
}

/** For times that other devices will read. */
export function toServerTime(localMs: number): number {
  return localMs - getSkewMs();
}

export function toLocalTime(serverMs: number): number {
  return serverMs + getSkewMs();
}
