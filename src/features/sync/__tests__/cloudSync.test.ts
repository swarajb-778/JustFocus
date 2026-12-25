import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeCloud } from "./fakeSupabase";

let cloud: FakeCloud;

vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseBrowserClient: () => cloud.client(),
}));

const LAPTOP_USER = "user-1";

async function loadModules() {
  vi.resetModules();
  return {
    sync: await import("../cloudSync"),
    app: (await import("@/store/useAppStore")).useAppStore,
    settings: (await import("@/store/useSettingsStore")).useSettingsStore,
    tasks: (await import("@/features/tasks/useTasksStore")).useTasksStore,
    timer: (await import("@/features/timer/useTimerStore")).useTimerStore,
    sessions: (await import("@/features/sessions/useSessionManager")).useSessionStore,
    db: (await import("@/db/indexedDb")).justFocusDb,
    note: await import("@/features/notepad/notepadStorage"),
    streaks: await import("@/features/stats/focusScore"),
  };
}

type Modules = Awaited<ReturnType<typeof loadModules>>;

/** Every tab has its own stores; tabs of one device share localStorage. */
async function createDevice() {
  let storage: Record<string, string> = {};

  /** Swaps this device's localStorage in, runs, and stores it away again. */
  const withStorage = async <T>(run: () => T | Promise<T>): Promise<T> => {
    window.localStorage.clear();
    Object.entries(storage).forEach(([k, v]) => window.localStorage.setItem(k, v));
    const result = await run();
    storage = Object.fromEntries(
      Array.from({ length: window.localStorage.length }, (_, i) => {
        const key = window.localStorage.key(i)!;
        return [key, window.localStorage.getItem(key)!];
      })
    );
    return result;
  };

  const openTab = async () => {
    const modules = await withStorage(loadModules);
    const use = <T>(run: (m: Modules) => T | Promise<T>): Promise<T> =>
      withStorage(() => run(modules));
    const sync = (userId = LAPTOP_USER) =>
      use(async (m) => {
        cloud.currentUserId = userId;
        m.app.getState().setAuthUser({ id: userId, email: `${userId}@example.com` });
        await m.sync.syncNow();
        return m.sync.useCloudSyncStore.getState();
      });
    return { use, sync };
  };

  return { ...(await openTab()), openTab };
}

const stat = (id: string, daysAgo: number, duration = 1500) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return {
    id,
    date: new Intl.DateTimeFormat("en-CA").format(date),
    timestamp: date.getTime(),
    duration,
    type: "pomodoro" as const,
  };
};

beforeEach(() => {
  cloud = new FakeCloud();
});

describe("cloud sync between two devices of one account", () => {
  it("carries streak, settings, tasks, sessions and notes to a new phone", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    await laptop.use(async (m) => {
      await m.db.bulkPutStats([stat("a", 0), stat("b", 1), stat("c", 2)]);
      await m.db.putSession({
        id: "s1", startedAt: 1, endedAt: 2, focusSeconds: 60, breakSeconds: 0,
        timersCompleted: 1, tasksCompleted: 0, endReason: "manual", rating: 5,
      });
      m.settings.getState().setModeTheme("focus", "Aurora");
      m.tasks.getState().addTask({ name: "Write report" });
      m.note.saveNotepadContent("<p>Idea</p>");
    });

    expect(await laptop.sync()).toMatchObject({ status: "ok", error: null });
    expect(await phone.sync()).toMatchObject({ status: "ok", error: null });

    await phone.use(async (m) => {
      const stats = await m.db.getAllStats();
      expect(m.streaks.computeStreaks(stats).currentStreak).toBe(3);
      expect(await m.db.getAllSessions()).toHaveLength(1);
      expect(m.settings.getState().settings.focusTheme.focusTheme).toBe("Aurora");
      expect(m.tasks.getState().tasks.map((t) => t.name)).toEqual(["Write report"]);
      expect(m.note.loadNotepadContent()).toBe("<p>Idea</p>");
    });
  });

  it("keeps the laptop's setup when a stock phone syncs first", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    await laptop.use((m) => m.settings.getState().setSetting("clock", "clockStyle", "24h"));
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    for (const device of [laptop, phone]) {
      await device.use((m) =>
        expect(m.settings.getState().settings.clock.clockStyle).toBe("24h")
      );
    }
  });

  it("does not resurrect a task deleted on the other device", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    await laptop.use((m) => void m.tasks.getState().addTask({ name: "Old" }));
    await laptop.sync();
    await phone.sync();
    await phone.use((m) => m.tasks.getState().clearAllTasks());
    await phone.sync();
    await laptop.sync();
    await laptop.use((m) => expect(m.tasks.getState().tasks).toEqual([]));
    expect(cloud.table("tasks").size).toBe(0);
  });

  it("uncounts a task everywhere when it is unticked on the other device", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    const doneToday = async (m: Modules) =>
      m.streaks.aggregateStats(await m.db.getAllStats()).tasksCompleted;
    const toggleFirstTask = (m: Modules) => {
      const [task] = m.tasks.getState().tasks;
      m.tasks.getState().toggleComplete(task.ulid);
    };

    await laptop.use(async (m) => {
      m.tasks.getState().addTask({ name: "Report" });
      m.tasks.getState().addTask({ name: "Still to do, so no confetti" });
      toggleFirstTask(m);
      await vi.waitFor(async () => expect(await doneToday(m)).toBe(1));
    });
    await laptop.sync();
    await phone.sync();
    await phone.use(async (m) => {
      expect(await doneToday(m)).toBe(1);
      toggleFirstTask(m);
      await vi.waitFor(async () => expect(await doneToday(m)).toBe(0));
    });
    await phone.sync();
    await laptop.sync();
    await laptop.use(async (m) => expect(await doneToday(m)).toBe(0));
  });

  it("keeps edits typed while a sync is in flight", async () => {
    const laptop = await createDevice();
    const ulid = await laptop.use(
      (m) => m.tasks.getState().addTask({ name: "Draft" }).ulid
    );
    await laptop.use(async (m) => {
      cloud.beforeNext = {
        table: "tasks",
        run: () => m.tasks.getState().updateTask(ulid, { name: "Draft v2" }),
      };
    });
    await laptop.sync();
    await laptop.use((m) =>
      expect(m.tasks.getState().tasks[0].name).toBe("Draft v2")
    );
  });

  it("does not delete local tasks when the session silently expired", async () => {
    const laptop = await createDevice();
    await laptop.use((m) => void m.tasks.getState().addTask({ name: "Keep me" }));
    await laptop.sync();
    const state = await laptop.use(async (m) => {
      cloud.currentUserId = null;
      await m.sync.syncNow();
      return m.sync.useCloudSyncStore.getState();
    });
    expect(state.status).toBe("error");
    await laptop.use((m) => expect(m.tasks.getState().tasks).toHaveLength(1));
  });

  it("settles after one round instead of re-pushing the same tasks", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    await laptop.use((m) => void m.tasks.getState().addTask({ name: "L" }));
    await phone.use((m) => void m.tasks.getState().addTask({ name: "P" }));
    await laptop.sync();
    await phone.sync();
    await laptop.sync();
    const cloudTasks = () =>
      JSON.stringify(Array.from(cloud.table("tasks").values()));
    const settled = cloudTasks();
    // Checked after every sync: two devices undoing each other end where they began
    for (const device of [phone, laptop, phone]) {
      await device.sync();
      expect(cloudTasks()).toBe(settled);
    }
  });

  it("copies uploaded wallpapers to the other device", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    const upload = { id: "w1", name: "Beach", mimeType: "image/png", createdAt: 1 };
    await laptop.use(async (m) => {
      await m.db.putCustomTheme({
        ...upload, blob: new Blob(["img"], { type: "image/png" }),
        dataUrl: "data:image/png;base64,aW1n", sizeBytes: 3,
      });
      m.settings.getState().updateGroup("customBackgrounds", { uploads: [upload] });
    });
    await laptop.sync();
    expect(await phone.sync()).toMatchObject({ status: "ok" });
    await phone.use(async (m) =>
      expect((await m.db.getCustomTheme("w1"))?.sizeBytes).toBe(3)
    );
  });
});

describe("what a sync transfers", () => {
  it("brings back a task whose deletion was undone after it had synced", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    const ulid = await laptop.use(
      (m) => m.tasks.getState().addTask({ name: "Oops" }).ulid
    );
    await laptop.sync();
    await laptop.use((m) => m.tasks.getState().deleteTask(ulid));
    await laptop.sync();
    expect(cloud.table("tasks").size).toBe(0);

    await laptop.use((m) => m.app.getState().toasts.at(-1)?.action?.onSelect());
    await laptop.sync();
    await phone.sync();
    for (const device of [laptop, phone]) {
      await device.use((m) =>
        expect(m.tasks.getState().tasks.map((t) => t.name)).toEqual(["Oops"])
      );
    }
  });

  it("keeps a task deleted that was undone and deleted again during one sync", async () => {
    const laptop = await createDevice();
    const ulid = await laptop.use(
      (m) => m.tasks.getState().addTask({ name: "Back and forth" }).ulid
    );
    await laptop.sync();
    await laptop.use((m) => {
      m.tasks.getState().deleteTask(ulid);
      const undo = m.app.getState().toasts.at(-1)!.action!.onSelect;
      // Request by request: the deletion, reading the cloud, uploading the task
      const steps = [undo, () => {}, () => m.tasks.getState().deleteTask(ulid)];
      const next = () => {
        const run = steps.shift();
        if (!run) return;
        cloud.beforeNext = { table: "tasks", run: () => (run(), next()) };
      };
      next();
    });
    await laptop.sync();
    await laptop.sync();
    await laptop.use((m) => expect(m.tasks.getState().tasks).toEqual([]));
    expect(cloud.table("tasks").size).toBe(0);
  });

  it("asks only for recent rows once it has seen the whole history", async () => {
    const longAgo = Date.now() - 90 * 24 * 60 * 60_000;
    for (let i = 0; i < 50; i += 1) {
      cloud.table("focus_sessions").set(`old-${i}`, {
        id: `old-${i}`, user_id: LAPTOP_USER, started_at: longAgo, ended_at: longAgo,
        focus_seconds: 60, break_seconds: 0, timers_completed: 1, tasks_completed: 0,
        end_reason: "manual", rating: null, created_at: new Date(longAgo).toISOString(),
      });
    }
    const laptop = await createDevice();
    await laptop.sync();
    await laptop.use(async (m) =>
      expect(await m.db.getAllSessions()).toHaveLength(50)
    );
    cloud.rowsSent.clear();
    await laptop.sync();
    expect(cloud.rowsSent.get("focus_sessions") ?? 0).toBeLessThan(50);
  });
});

describe("two tabs in one browser", () => {
  it("does not let a tab that missed an update undo it", async () => {
    const laptop = await createDevice();
    await laptop.sync();
    const staleTab = await laptop.openTab();
    await laptop.use((m) => {
      m.settings.getState().setSetting("clock", "clockStyle", "24h");
      m.tasks.getState().addTask({ name: "From the first tab" });
    });
    await laptop.sync();

    await staleTab.sync();
    await staleTab.use((m) => {
      expect(m.settings.getState().settings.clock.clockStyle).toBe("24h");
      expect(m.tasks.getState().tasks).toHaveLength(1);
    });
    expect(cloud.table("user_settings").get(LAPTOP_USER)?.settings).toMatchObject({
      clock: { clockStyle: "24h" },
    });
  });

  it("does not let a second tab bring back a task deleted on the phone", async () => {
    const laptop = await createDevice();
    const phone = await createDevice();
    await laptop.use((m) => void m.tasks.getState().addTask({ name: "Done with it" }));
    // Opened before the first sync, so it never saw the task reach the cloud
    const secondTab = await laptop.openTab();
    await laptop.sync();
    await phone.sync();
    await phone.use((m) => m.tasks.getState().clearAllTasks());
    await phone.sync();

    await secondTab.sync();
    await secondTab.use((m) => expect(m.tasks.getState().tasks).toEqual([]));
    expect(cloud.table("tasks").size).toBe(0);
  });
});

describe("switching accounts on one device", () => {
  it("never mixes two people's data and restores it on return", async () => {
    const shared = await createDevice();
    await shared.use(async (m) => {
      m.tasks.getState().addTask({ name: "Private A" });
      await m.db.putStat(stat("a", 0));
    });
    await shared.sync("user-a");
    // Edited offline, so user A's latest change never reached the cloud.
    await shared.use((m) => void m.tasks.getState().addTask({ name: "Unsynced A" }));

    expect(await shared.sync("user-b")).toMatchObject({ status: "ok" });
    await shared.use(async (m) => {
      expect(m.tasks.getState().tasks).toEqual([]);
      expect(await m.db.getAllStats()).toEqual([]);
    });
    const rows = Array.from(cloud.table("tasks").values());
    expect(rows.every((row) => row.user_id === "user-a")).toBe(true);

    await shared.sync("user-a");
    await shared.use(async (m) => {
      expect(m.tasks.getState().tasks.map((t) => t.name)).toEqual([
        "Private A",
        "Unsynced A",
      ]);
      expect(await m.db.getAllStats()).toHaveLength(1);
    });
  });

  it("credits a running timer to whoever is signed in at the time", async () => {
    const shared = await createDevice();
    await shared.sync("user-a");
    await shared.use((m) =>
      m.timer.getState().start({ now: Date.now() - 10 * 60_000 })
    );

    expect(await shared.sync("user-b")).toMatchObject({ status: "ok" });
    await shared.use(async (m) => {
      expect(m.timer.getState().isRunning).toBe(true);
      expect(m.sessions.getState().activeSession).toBeNull();
      expect(await m.db.getAllStats()).toEqual([]);
      expect(await m.db.getAllSessions()).toEqual([]);

      // One more minute passes: only that minute is B's
      m.timer.setState({ elapsedSec: 660, remainingSec: 840 });
      await m.timer.getState().flushPartialCredit();
      expect((await m.db.getAllStats()).map((s) => s.duration)).toEqual([60]);
      m.timer.getState().resetSegment();
    });
    expect(cloud.table("focus_sessions").size).toBe(0);

    await shared.sync("user-a");
    await shared.use(async (m) => {
      expect((await m.db.getAllStats()).map((s) => s.duration)).toEqual([600]);
      expect(await m.db.getAllSessions()).toMatchObject([{ focusSeconds: 600 }]);
    });
  });

  it("hands over the timer of a tab that did not do the switching", async () => {
    const shared = await createDevice();
    await shared.sync("user-a");
    const otherTab = await shared.openTab();
    await otherTab.sync("user-a");
    const statId = await otherTab.use((m) => {
      m.timer.getState().start({ now: Date.now() - 10 * 60_000 });
      return m.timer.getState().activeStatId;
    });

    await shared.sync("user-b");
    await otherTab.sync("user-b");
    await otherTab.use((m) => {
      const { activeStatId, creditOffsetSec, isRunning } = m.timer.getState();
      expect(isRunning).toBe(true);
      expect(activeStatId).not.toBe(statId);
      expect(creditOffsetSec).toBe(600);
      // The previous account's session must not come back from this tab's memory
      m.sessions.getState().recordFocusProgress(30);
      expect(m.sessions.getState().activeSession?.focusSeconds).toBe(30);
      m.timer.getState().resetSegment();
    });
  });

  it("keeps the data of a person whose account was deleted and created again", async () => {
    const laptop = await createDevice();
    await laptop.use((m) => void m.tasks.getState().addTask({ name: "Still mine" }));
    await laptop.sync("old-id");
    cloud.tables.clear();

    await laptop.use(async (m) => {
      cloud.currentUserId = "new-id";
      m.app.getState().setAuthUser({ id: "new-id", email: "Old-ID@example.com" });
      await m.sync.syncNow();
    });
    await laptop.use((m) => expect(m.tasks.getState().tasks).toHaveLength(1));
    expect(Array.from(cloud.table("tasks").values())).toMatchObject([
      { name: "Still mine", user_id: "new-id" },
    ]);
  });

  it.each([
    ["the same person continues", ["user-b", "user-a"]],
    ["the first person comes back right away", ["user-a"]],
  ])("survives an interrupted switch when %s", async (_case, nextUsers) => {
    const shared = await createDevice();
    await shared.use(async (m) => {
      m.tasks.getState().addTask({ name: "Private A" });
      await m.db.putStat(stat("a", 0));
      window.localStorage.setItem("justfocus_profile_v1", '{"firstName":"A"}');
    });
    await shared.sync("user-a");
    await shared.use((m) => void m.tasks.getState().addTask({ name: "Unsynced A" }));

    // The tab dies halfway: A's stats are gone locally, B's are not loaded yet
    await shared.use((m) => {
      vi.spyOn(m.db, "clearSessions").mockRejectedValueOnce(new Error("closed"));
    });
    expect(await shared.sync("user-b")).toMatchObject({ status: "error" });

    for (const user of nextUsers) {
      expect(await shared.sync(user)).toMatchObject({ status: "ok", error: null });
      if (user === "user-b") {
        await shared.use((m) => {
          expect(m.tasks.getState().tasks).toEqual([]);
          expect(window.localStorage.getItem("justfocus_profile_v1")).toBeNull();
        });
      }
    }
    await shared.use(async (m) => {
      expect(m.tasks.getState().tasks.map((t) => t.name)).toEqual([
        "Private A",
        "Unsynced A",
      ]);
      expect(await m.db.getAllStats()).toHaveLength(1);
      expect(window.localStorage.getItem("justfocus_profile_v1")).toContain("A");
    });
    const owners = Array.from(cloud.table("tasks").values()).map((r) => r.user_id);
    expect(new Set(owners)).toEqual(new Set(["user-a"]));
  });
});
