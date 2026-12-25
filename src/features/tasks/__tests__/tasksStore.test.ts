import { beforeEach, describe, expect, it, vi } from "vitest";
import confetti from "canvas-confetti";
import { justFocusDb } from "@/db/indexedDb";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { aggregateStats } from "@/features/stats/focusScore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import {
  LATER_BAR_DROP_ID,
  TASKS_STORAGE_KEY,
  TASK_MAX_LENGTH,
  getActiveFocusTask,
  getEffectiveTaskDurationSec,
  getRemainingTaskCount,
  getTaskEtaSummary,
  getTaskSubtasks,
  getTopLevelTasks,
  mergeTasks,
  useTasksStore,
} from "../useTasksStore";

vi.mock("canvas-confetti", () => ({
  default: vi.fn(),
}));

const confettiMock = vi.mocked(confetti);

function resetAllStores() {
  window.localStorage.clear();
  useTasksStore.setState({
    tasks: [],
    laterOpen: false,
    collapsedParents: {},
    deletedUlids: [],
    syncState: "idle",
    lastSyncedAt: null,
    syncError: null,
  });
  useSettingsStore.getState().resetSettings();
  useAppStore.setState({
    dashboardMode: "focus",
    activeDrawer: null,
    settingsOpen: false,
    settingsTab: "themes",
  });
  confettiMock.mockClear();
}

describe("useTasksStore — ULID CRUD, Subtasks, ETAs, Later & Drag Reorder", () => {
  beforeEach(async () => {
    resetAllStores();
    await justFocusDb.clearStats();
  });

  it("creates ULID-keyed tasks with random emoji, enforces 40-char title limit, and cascades subtask deletes", () => {
    const store = useTasksStore.getState();

    const longName = "A".repeat(60);
    const parent = store.addTask({ name: longName, durationSec: 1800 });

    expect(parent.ulid).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(parent.name).toHaveLength(TASK_MAX_LENGTH);
    expect(parent.emoji.length).toBeGreaterThan(0);
    expect(parent.durationSec).toBe(1800);
    expect(parent.later).toBe(false);
    expect(parent.parentUlid).toBeNull();

    const sub1 = store.addSubtask(parent.ulid, { name: "Step 1", durationSec: 600 });
    const sub2 = store.addSubtask(parent.ulid, { name: "Step 2", durationSec: 300 });
    expect(sub1?.parentUlid).toBe(parent.ulid);
    expect(sub2?.parentUlid).toBe(parent.ulid);
    expect(useTasksStore.getState().tasks).toHaveLength(3);

    // Deleting parent cascades to all subtasks
    useTasksStore.getState().deleteTask(parent.ulid);
    expect(useTasksStore.getState().tasks).toHaveLength(0);
  });

  it("duplicates a parent task together with all of its subtasks", () => {
    const parent = useTasksStore.getState().addTask({
      name: "Ship v2.6",
      emoji: "🚀",
      tagColor: "#9D3BFF",
      durationSec: 1800,
    });
    useTasksStore.getState().addSubtask(parent.ulid, {
      name: "Write tests",
      durationSec: 900,
    });
    useTasksStore.getState().addSubtask(parent.ulid, {
      name: "Polish UI",
      durationSec: 600,
    });
    useTasksStore.getState().toggleComplete(parent.ulid, true);

    const clone = useTasksStore.getState().duplicateTask(parent.ulid);
    expect(clone).not.toBeNull();
    expect(clone!.ulid).not.toBe(parent.ulid);
    expect(clone!.name).toBe("Ship v2.6");
    expect(clone!.tagColor).toBe("#9D3BFF");
    expect(clone!.completed).toBe(false);

    const allTasks = useTasksStore.getState().tasks;
    const clonedSubs = getTaskSubtasks(allTasks, clone!.ulid);
    expect(clonedSubs).toHaveLength(2);
    expect(clonedSubs.map((s) => s.name)).toEqual(["Write tests", "Polish UI"]);
    expect(clonedSubs.every((s) => !s.completed)).toBe(true);
    expect(clonedSubs.every((s) => s.parentUlid === clone!.ulid)).toBe(true);
  });

  it("supports Tab indentToSubtask, Shift+Tab promoteSubtask, and Enter on empty subtask promotion", () => {
    const first = useTasksStore.getState().addTask({ name: "Design API" });
    const second = useTasksStore.getState().addTask({ name: "Draft schema" });

    // First task cannot be indented
    expect(useTasksStore.getState().indentToSubtask(first.ulid)).toBe(false);

    // Tab nests second task under first
    expect(useTasksStore.getState().indentToSubtask(second.ulid)).toBe(true);
    let tasks = useTasksStore.getState().tasks;
    expect(tasks.find((t) => t.ulid === second.ulid)?.parentUlid).toBe(first.ulid);

    // Enter on non-empty subtask inserts another sibling subtask below it
    const emptySub = useTasksStore.getState().addTaskAfter(second.ulid);
    expect(emptySub.parentUlid).toBe(first.ulid);
    expect(emptySub.name).toBe("");

    // Enter on empty subtask promotes it to a regular top-level task
    const promoted = useTasksStore.getState().addTaskAfter(emptySub.ulid);
    expect(promoted.ulid).toBe(emptySub.ulid);
    tasks = useTasksStore.getState().tasks;
    expect(tasks.find((t) => t.ulid === emptySub.ulid)?.parentUlid).toBeNull();

    // Shift+Tab promotes `second` back to a top-level task immediately after `first`
    expect(useTasksStore.getState().promoteSubtask(second.ulid)).toBe(true);
    tasks = useTasksStore.getState().tasks;
    const topNames = getTopLevelTasks(tasks, false).map((t) => t.name);
    expect(topNames).toEqual(["Design API", "Draft schema", ""]);
  });

  it("rolls up subtask ETAs on parent tasks and computes breaks, finish clock, and completion percent", () => {
    const p1 = useTasksStore.getState().addTask({
      name: "Parent with subs",
      durationSec: 3600, // Should be overridden by subtasks sum (600 + 1200 = 1800)
    });
    const s1 = useTasksStore.getState().addSubtask(p1.ulid, {
      name: "Sub 1",
      durationSec: 600,
    })!;
    useTasksStore.getState().addSubtask(p1.ulid, {
      name: "Sub 2",
      durationSec: 1200,
    });
    useTasksStore.getState().addTask({
      name: "Standalone task",
      durationSec: 900,
    });

    const nowMs = 1_700_000_000_000;
    const tasks = useTasksStore.getState().tasks;

    expect(getEffectiveTaskDurationSec(p1, tasks)).toBe(1800);

    // 3 uncompleted leaves: 600 + 1200 + 900 = 2700s work, plus 2 breaks of 300s = 600s -> 3300s remaining
    const summaryWithBreaks = getTaskEtaSummary(tasks, true, 300, nowMs);
    expect(summaryWithBreaks.totalSeconds).toBe(2700);
    expect(summaryWithBreaks.remainingWorkSeconds).toBe(2700);
    expect(summaryWithBreaks.breakSeconds).toBe(600);
    expect(summaryWithBreaks.remainingSeconds).toBe(3300);
    expect(summaryWithBreaks.estimatedFinishAt).toBe(nowMs + 3300 * 1000);
    expect(summaryWithBreaks.completionPercent).toBe(0);
    expect(summaryWithBreaks.allDone).toBe(false);

    // Complete Sub 1 (600s of 2700s = 22%)
    useTasksStore.getState().toggleComplete(s1.ulid);
    const updatedTasks = useTasksStore.getState().tasks;
    const afterSub1 = getTaskEtaSummary(updatedTasks, true, 300, nowMs);
    expect(afterSub1.totalSeconds).toBe(2700);
    expect(afterSub1.remainingWorkSeconds).toBe(2100);
    expect(afterSub1.breakSeconds).toBe(300); // 1 break between remaining 2 leaves
    expect(afterSub1.remainingSeconds).toBe(2400);
    expect(afterSub1.completionPercent).toBe(22);
  });

  it("strictly excludes Later tasks from active focus task, remaining count, and ETA summary, and keeps subtasks with parent", () => {
    const todayParent = useTasksStore.getState().addTask({
      name: "Today parent",
      durationSec: 900,
    });
    const todaySub1 = useTasksStore.getState().addSubtask(todayParent.ulid, {
      name: "Today sub 1",
      durationSec: 600,
    })!;
    const todaySub2 = useTasksStore.getState().addSubtask(todayParent.ulid, {
      name: "Today sub 2",
      durationSec: 600,
    })!;

    const laterParent = useTasksStore.getState().addTask({
      name: "Backlog task",
      durationSec: 3600,
    });
    const laterSub = useTasksStore.getState().addSubtask(laterParent.ulid, {
      name: "Backlog child",
      durationSec: 1800,
    })!;

    // Move backlog parent to Later -> child follows automatically
    expect(useTasksStore.getState().toggleLater(laterParent.ulid, true)).toBe(true);
    let tasks = useTasksStore.getState().tasks;
    expect(tasks.find((t) => t.ulid === laterParent.ulid)?.later).toBe(true);
    expect(tasks.find((t) => t.ulid === laterSub.ulid)?.later).toBe(true);

    // Active focus task picks first uncompleted Today subtask
    expect(getActiveFocusTask(tasks)?.ulid).toBe(todaySub1.ulid);
    expect(getRemainingTaskCount(tasks)).toBe(1);
    expect(getTaskEtaSummary(tasks, false, 600).totalSeconds).toBe(1200);

    // Completing todaySub1 advances active focus task to todaySub2
    useTasksStore.getState().toggleComplete(todaySub1.ulid);
    tasks = useTasksStore.getState().tasks;
    expect(getActiveFocusTask(tasks)?.ulid).toBe(todaySub2.ulid);

    // Completing todaySub2 auto-completes parent -> active focus is null (Later still ignored!)
    useTasksStore.getState().toggleComplete(todaySub2.ulid);
    tasks = useTasksStore.getState().tasks;
    expect(getActiveFocusTask(tasks)).toBeNull();
    expect(getRemainingTaskCount(tasks)).toBe(0);
    expect(getTaskEtaSummary(tasks, false, 600).allDone).toBe(true);
  });

  it("logs IndexedDB task stat and triggers confetti ONLY when all Today tasks become done", async () => {
    const t1 = useTasksStore.getState().addTask({ name: "Task 1", durationSec: 900 });
    const t2 = useTasksStore.getState().addTask({ name: "Task 2", durationSec: 900 });
    const laterTask = useTasksStore.getState().addTask({
      name: "Someday task",
      durationSec: 900,
      later: true,
    });

    // Complete first Today task -> stat logged, NO confetti yet
    useTasksStore.getState().toggleComplete(t1.ulid);
    expect(confettiMock).not.toHaveBeenCalled();

    // Complete second (final) Today task -> stat logged AND confetti triggers (Later ignored!)
    useTasksStore.getState().toggleComplete(t2.ulid);
    expect(confettiMock).toHaveBeenCalledTimes(1);

    // Wait a tick for async IndexedDB putStat calls to resolve
    await new Promise((r) => setTimeout(r, 15));
    const stats = await justFocusDb.getAllStats();
    const taskStats = stats.filter((s) => s.type === "tasks");
    expect(taskStats).toHaveLength(2);
    expect(taskStats.every((s) => s.duration === 1)).toBe(true);

    // Completing Later task does NOT re-trigger Today all-done confetti
    confettiMock.mockClear();
    useTasksStore.getState().toggleComplete(laterTask.ulid);
    expect(confettiMock).not.toHaveBeenCalled();
  });

  describe("a task that is unticked again", () => {
    const {
      addTask,
      addSubtask,
      addTaskAfter,
      indentToSubtask,
      reorderTasks,
      toggleComplete,
    } = useTasksStore.getState();
    const expectDoneToday = (count: number) =>
      vi.waitFor(async () =>
        expect(aggregateStats(await justFocusDb.getAllStats()).tasksCompleted).toBe(count)
      );

    it("no longer counts as done today, in the statistics or in the session", async () => {
      useSessionStore.getState().resetSessionStore();
      useSessionStore.getState().ensureSession();
      const doneInSession = () =>
        useSessionStore.getState().activeSession?.tasksCompleted;
      const task = addTask({ name: "Report" });

      toggleComplete(task.ulid);
      await expectDoneToday(1);
      expect(doneInSession()).toBe(1);

      toggleComplete(task.ulid);
      await expectDoneToday(0);
      expect(doneInSession()).toBe(0);

      toggleComplete(task.ulid);
      await expectDoneToday(1);
      expect(doneInSession()).toBe(1);
    });

    it("is not counted after a quick double tap either", async () => {
      const task = addTask({ name: "Report" });
      const other = addTask({ name: "Mail" });
      toggleComplete(task.ulid);
      toggleComplete(task.ulid);
      toggleComplete(other.ulid);
      await expectDoneToday(1);
      expect(await justFocusDb.getAllStats()).toContainEqual(
        expect.objectContaining({ id: expect.stringContaining(task.ulid), duration: 0 })
      );
    });

    it("wins over a tick from a device whose clock is ahead", async () => {
      const task = addTask({ name: "Report" });
      toggleComplete(task.ulid);
      await expectDoneToday(1);
      const [ticked] = await justFocusDb.getAllStats();
      const ahead = { ...ticked, timestamp: ticked.timestamp + 300_000 };
      await justFocusDb.putStat(ahead);

      toggleComplete(task.ulid);
      await expectDoneToday(0);
      const [unticked] = await justFocusDb.getAllStats();
      expect(unticked.timestamp).toBeGreaterThan(ahead.timestamp);
    });

    it.each<[string, (parentUlid: string, stepUlid: string) => void]>([
      ["a new step", (parentUlid) => addSubtask(parentUlid, { name: "Step" })],
      ["Enter after its last step", (_, stepUlid) => addTaskAfter(stepUlid)],
      ["indenting the task below", () => indentToSubtask(addTask({ name: "Step" }).ulid)],
      [
        "a step dragged over from another task",
        (_, stepUlid) => {
          const other = addTask({ name: "Other" });
          reorderTasks(addSubtask(other.ulid, { name: "Step" })!.ulid, stepUlid);
        },
      ],
    ])("is uncounted as well when it is reopened by %s", async (_how, reopen) => {
      const parent = addTask({ name: "Report" });
      const step = addSubtask(parent.ulid, { name: "Draft" })!;
      toggleComplete(parent.ulid);
      await expectDoneToday(1);

      reopen(parent.ulid, step.ulid);
      const { tasks } = useTasksStore.getState();
      expect(tasks.find((t) => t.ulid === parent.ulid)?.completed).toBe(false);
      await expectDoneToday(0);
    });

    it("stays counted when it is deleted instead", async () => {
      const task = addTask({ name: "Report" });
      const other = addTask({ name: "Mail" });
      toggleComplete(task.ulid);
      useTasksStore.getState().deleteTask(task.ulid);
      toggleComplete(other.ulid);
      await expectDoneToday(2);
    });

    it("also uncounts the parent task that is no longer complete", async () => {
      const parent = addTask({ name: "Report" });
      const step = addSubtask(parent.ulid, { name: "Draft" })!;
      toggleComplete(parent.ulid);
      await expectDoneToday(1);
      toggleComplete(step.ulid);
      await expectDoneToday(0);
    });
  });

  it("reorders tasks within Today, within Later, and across the Later bar keeping subtasks attached", () => {
    const a = useTasksStore.getState().addTask({ name: "A" });
    const aSub = useTasksStore.getState().addSubtask(a.ulid, { name: "A-sub" })!;
    const b = useTasksStore.getState().addTask({ name: "B" });
    const c = useTasksStore.getState().addTask({ name: "C" });

    // Reorder within Today: move C before A
    useTasksStore.getState().reorderTasks(c.ulid, a.ulid);
    expect(
      getTopLevelTasks(useTasksStore.getState().tasks, false).map((t) => t.name)
    ).toEqual(["C", "A", "B"]);

    // Drag A across the Later bar -> moves A + A-sub to Later and opens laterOpen
    useTasksStore.getState().reorderTasks(a.ulid, LATER_BAR_DROP_ID);
    let tasks = useTasksStore.getState().tasks;
    expect(useTasksStore.getState().laterOpen).toBe(true);
    expect(getTopLevelTasks(tasks, false).map((t) => t.name)).toEqual(["C", "B"]);
    expect(getTopLevelTasks(tasks, true).map((t) => t.name)).toEqual(["A"]);
    expect(tasks.find((t) => t.ulid === aSub.ulid)?.later).toBe(true);

    // Drag B directly onto A in Later -> moves B to Later ahead of A
    useTasksStore.getState().reorderTasks(b.ulid, a.ulid);
    tasks = useTasksStore.getState().tasks;
    expect(getTopLevelTasks(tasks, true).map((t) => t.name)).toEqual(["B", "A"]);

    // Reorder within Later: move A before B
    useTasksStore.getState().reorderTasks(a.ulid, b.ulid);
    tasks = useTasksStore.getState().tasks;
    expect(getTopLevelTasks(tasks, true).map((t) => t.name)).toEqual(["A", "B"]);

    // Drag A back across Later bar -> returns A + A-sub to Today!
    useTasksStore.getState().reorderTasks(a.ulid, LATER_BAR_DROP_ID);
    tasks = useTasksStore.getState().tasks;
    expect(getTopLevelTasks(tasks, false).map((t) => t.name)).toEqual(["C", "A"]);
    expect(tasks.find((t) => t.ulid === aSub.ulid)?.later).toBe(false);
  });

  it("persists tasks and laterOpen state to localStorage under justfocus_tasks_v1", () => {
    useTasksStore.getState().addTask({ name: "Persisted task", durationSec: 1800 });
    useTasksStore.getState().setLaterOpen(true);

    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as {
      state: { tasks: Array<{ name: string }>; laterOpen: boolean };
    };
    expect(parsed.state.tasks[0]?.name).toBe("Persisted task");
    expect(parsed.state.laterOpen).toBe(true);
  });

  it("settles on the cloud's copy when neither version of a task is newer", () => {
    const base = useTasksStore.getState().addTask({ name: "Same edit time" });
    const [merged] = mergeTasks({
      local: [{ ...base, order: 0 }],
      remote: new Map([[base.ulid, { ...base, order: 1 }]]),
      synced: new Set([base.ulid]),
      deleted: new Set(),
    });
    expect(merged.order).toBe(1);
  });

  it("puts a deleted task back where it was when the user undoes it", () => {
    const { addTask, addSubtask, deleteTask } = useTasksStore.getState();
    const names = () => useTasksStore.getState().tasks.map((t) => t.name);
    addTask({ name: "First" });
    const second = addTask({ name: "Second" });
    addSubtask(second.ulid, { name: "Step" });
    addTask({ name: "Third" });

    deleteTask(second.ulid);
    expect(names()).toEqual(["First", "Third"]);
    const toast = useAppStore.getState().toasts.at(-1);
    expect(toast?.message).toContain("Second");

    toast?.action?.onSelect();
    expect(names()).toEqual(["First", "Second", "Step", "Third"]);
    expect(useTasksStore.getState().deletedUlids).toEqual([]);
  });

  it("does not offer to undo the removal of an empty row", () => {
    useAppStore.setState({ toasts: [] });
    const { ulid } = useTasksStore.getState().addTask();
    useTasksStore.getState().deleteTask(ulid);
    expect(useAppStore.getState().toasts).toEqual([]);
  });
});
