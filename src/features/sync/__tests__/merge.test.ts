import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeWithDefaultSettings } from "@/store/useSettingsStore";
import { diffStats, isSame, mergeNote, mergeSettings } from "../merge";

const base = DEFAULT_SETTINGS;

describe("mergeSettings", () => {
  it("lets a never-synced default device adopt the cloud customisations", () => {
    const cloud = mergeWithDefaultSettings({
      focusTheme: { focusTheme: "Aurora" },
      pomodorotimer: { pomodoroDuration: 3000 },
    });
    expect(mergeSettings(base, base, cloud)).toEqual(cloud);
  });

  it("never lets cloud defaults wipe local customisations", () => {
    const local = mergeWithDefaultSettings({ clock: { clockStyle: "24h" } });
    expect(mergeSettings(base, local, base).clock.clockStyle).toBe("24h");
  });

  it("combines edits of different fields made on two devices", () => {
    const laptop = mergeWithDefaultSettings({ clock: { showSeconds: true } });
    const phone = mergeWithDefaultSettings({ clock: { clockStyle: "24h" } });
    expect(mergeSettings(base, laptop, phone).clock).toMatchObject({
      showSeconds: true,
      clockStyle: "24h",
    });
  });

  it("propagates list additions and deletions from both sides", () => {
    const videos = (ids: string[]) =>
      mergeWithDefaultSettings({ themes: { videos: ids as never } });
    const merged = mergeSettings(
      videos(["a", "b"]),
      videos(["b", "local"]),
      videos(["a", "remote"])
    );
    expect(merged.themes.videos).toEqual(["local", "remote"]);
  });

  it("treats jsonb key reordering as equal", () => {
    expect(isSame({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 })).toBe(true);
  });
});

describe("mergeNote", () => {
  it("keeps both versions on conflict and honours a one-sided clear", () => {
    expect(mergeNote("old", "mine", "theirs")).toContain("mine");
    expect(mergeNote("old", "mine", "theirs")).toContain("theirs");
    expect(mergeNote("old", "", "old")).toBe("");
    expect(mergeNote("old", "old", "new")).toBe("new");
  });
});

describe("diffStats", () => {
  it("pushes new and longer local rows and pulls new and longer remote rows", () => {
    const stat = (id: string, duration: number) => ({
      id,
      duration,
      date: "2026-12-25",
      timestamp: 1,
      type: "pomodoro" as const,
    });
    const result = diffStats(
      [stat("new", 5), stat("longer", 90), stat("shorter", 30)],
      new Map([stat("longer", 60), stat("shorter", 60), stat("cloud", 10)].map((s) => [s.id, s]))
    );
    expect(result.toInsert.map((s) => s.id)).toEqual(["new"]);
    expect(result.toUpdate.map((s) => s.id)).toEqual(["longer"]);
    expect(result.toPull.map((s) => s.id)).toEqual(["shorter", "cloud"]);
  });

  it("goes by the latest change for tasks, because those can be unticked again", () => {
    const tick = (timestamp: number, duration: number) => ({
      id: "task-1",
      date: "2026-12-25",
      timestamp,
      duration,
      type: "tasks" as const,
    });
    const done = tick(1, 1);
    const unticked = tick(2, 0);
    const cloudWith = (row: typeof done) => new Map([[row.id, row]]);

    expect(diffStats([unticked], cloudWith(done))).toEqual({
      toInsert: [], toUpdate: [unticked], toPull: [],
    });
    expect(diffStats([done], cloudWith(unticked))).toEqual({
      toInsert: [], toUpdate: [], toPull: [unticked],
    });
  });
});
