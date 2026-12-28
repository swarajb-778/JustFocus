import { beforeEach, expect, it, vi } from "vitest";

type ServerClock = typeof import("../serverClock");
let clock: ServerClock;

const NOON = Date.UTC(2026, 11, 28, 12, 0, 0);
/** The header has whole seconds only, and the response takes a while to arrive. */
const respond = (serverNow: number, travelMs: number, skewMs: number) =>
  clock.noteServerTime(
    new Date(serverNow).toUTCString(),
    serverNow + travelMs + skewMs
  );

beforeEach(async () => {
  vi.resetModules();
  clock = await import("../serverClock");
});

it("leaves a clock alone that is about right", () => {
  respond(NOON + 900, 700, 100);
  expect(clock.toServerTime(NOON)).toBe(NOON);
  expect(clock.toLocalTime(NOON)).toBe(NOON);
});

it.each([
  ["ahead", 5 * 60_000],
  ["behind", -5 * 60_000],
])("corrects a clock that is minutes %s, despite slow responses", (_how, skewMs) => {
  respond(NOON + 100, 3_000, skewMs);
  respond(NOON + 10_050, 80, skewMs);
  respond(NOON + 20_700, 2_000, skewMs);
  expect(Math.abs(clock.toServerTime(NOON + skewMs) - NOON)).toBeLessThan(1_000);
  expect(clock.toLocalTime(clock.toServerTime(NOON))).toBe(NOON);
});

it("notices when the clock was set right again", () => {
  respond(NOON, 50, -5 * 60_000);
  for (let i = 1; i <= 10; i += 1) respond(NOON + i * 1_000, 50, 0);
  expect(clock.toServerTime(NOON)).toBe(NOON);
});

it("ignores a response without a readable time", () => {
  clock.noteServerTime(null);
  clock.noteServerTime("soon");
  expect(clock.toServerTime(NOON)).toBe(NOON);
});
