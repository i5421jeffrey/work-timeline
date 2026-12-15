import { describe, expect, it, vi } from "vitest";
import { addDays, format, startOfDay } from "date-fns";
import {
  dailyDeadline,
  dailyGroup,
  groupedDailyTasks,
  newDailyTask,
  timelineTasks,
} from "./daily";
import { newTask, setTaskDeadline, validateTask } from "./time";
import { createDemoStore } from "./store";
import type { Task } from "./types";

const now = new Date(2026, 11, 15, 12);
const project = (title: string, due: Date): Task => ({
  ...newTask(),
  title,
  planned_start: startOfDay(addDays(due, -1)).toISOString(),
  planned_end: due.toISOString(),
});

describe("daily task views", () => {
  it("captures only a name and urgency, inherits family defaults, and stays out of the timeline", () => {
    const root = newDailyTask("  Handle today  ", "immediate", now, "15:30");
    expect(root).toMatchObject({
      title: "Handle today",
      task_kind: "daily",
      daily_urgency: "immediate",
      project_id: null,
      show_on_timeline: false,
    });
    expect(format(new Date(root.planned_end), "HH:mm")).toBe("15:30");
    expect(validateTask(root)).toBeNull();
    const child = newDailyTask("Step", "today", now, "", root);
    expect(child).toMatchObject({
      parent_id: root.id,
      daily_urgency: "immediate",
      planned_end: root.planned_end,
      planned_start: root.planned_start,
      show_on_timeline: false,
    });
    expect(timelineTasks([root, child])).toEqual([]);
    expect(
      timelineTasks([{ ...root, show_on_timeline: true }, child]).map(
        (t) => t.id,
      ),
    ).toEqual([root.id, child.id]);
    const overdue = newDailyTask("Yesterday", "today", addDays(now, -1));
    expect(
      validateTask(newDailyTask("Overdue child", "today", now, "", overdue)),
    ).toBeNull();
  });
  it("includes due project work and children without duplicates, hides future work and keeps overdue dates", () => {
    const due = project("Project due", now),
      future = project("Future", addDays(now, 3));
    const parent = project("Future parent", addDays(now, 2));
    const child = { ...project("Due child", now), parent_id: parent.id };
    const old = newDailyTask("Old immediate", "immediate", addDays(now, -2));
    const immediate = newDailyTask("Immediate", "immediate", now);
    const later = newDailyTask("Later", "today", addDays(now, 1));
    const tasks = [due, future, parent, child, old, immediate, later];
    const original = structuredClone(tasks);
    const groups = groupedDailyTasks(tasks, now);
    expect(
      groups.find((g) => g.id === "overdue")!.tasks.map((t) => t.id),
    ).toEqual([old.id]);
    expect(
      groups.find((g) => g.id === "immediate")!.tasks.map((t) => t.id),
    ).toEqual([immediate.id]);
    expect(
      groups.find((g) => g.id === "today")!.tasks.map((t) => t.id),
    ).toEqual(expect.arrayContaining([due.id, parent.id]));
    const ids = groups.flatMap((g) => g.tasks.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(child.id);
    expect(ids).not.toContain(future.id);
    expect(ids).not.toContain(later.id);
    expect(dailyDeadline(parent, tasks)).toBe(Date.parse(child.planned_end));
    expect(tasks).toEqual(original);
    expect(dailyGroup(immediate, tasks, addDays(now, 1))).toBe("overdue");
  });
  it("groups blocked and undecided work separately and shows actual completions only on their completion day", () => {
    const waiting = {
      ...newDailyTask("Waiting", "immediate", now),
      health_status: "solution_pending" as const,
    };
    const blocked = {
      ...newDailyTask("Blocked", "today", now),
      health_status: "blocked" as const,
    };
    const done = {
      ...newDailyTask("Done", "today", now),
      status: "completed" as const,
      completed_at: now.toISOString(),
    };
    const oldDone = {
      ...done,
      id: "old-done",
      completed_at: addDays(now, -1).toISOString(),
    };
    const unknownDone = { ...done, id: "unknown-done", completed_at: null };
    const tasks = [waiting, blocked, done, oldDone, unknownDone];
    expect(dailyGroup(waiting, tasks, now)).toBe("waiting");
    expect(dailyGroup(blocked, tasks, now)).toBe("waiting");
    expect(dailyGroup(done, tasks, now)).toBe("completed");
    expect(dailyGroup(oldDone, tasks, now)).toBeNull();
    expect(dailyGroup(unknownDone, tasks, now)).toBeNull();
  });
  it("changes precise deadlines without losing duration when crossing the original start", () => {
    const task = newDailyTask("Due", "today", now, "17:00");
    const changed = setTaskDeadline(task, "2026-12-14T16:30");
    expect(
      Date.parse(changed.planned_end) - Date.parse(changed.planned_start),
    ).toBe(Date.parse(task.planned_end) - Date.parse(task.planned_start));
    expect(format(new Date(changed.planned_end), "HH:mm")).toBe("16:30");
    expect(validateTask(changed)).toBeNull();
  });
  it("persists family metadata and state, records repeat completion without erasing first completion, and guards invalid metadata", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      const store = createDemoStore();
      const root = newDailyTask("Persistent daily", "today", now);
      await store.saveTask(root);
      const child = {
        ...newDailyTask("Sub", "today", now, "", root),
        health_status: "blocked" as const,
      };
      await store.saveTask(child);
      let saved = (await store.load()).tasks.find((t) => t.id === root.id)!;
      expect(saved.health_status).toBe("blocked");
      await store.saveTask({
        ...saved,
        daily_urgency: "immediate",
        show_on_timeline: true,
        assigned_by: "Manager",
      });
      expect(
        (await store.load()).tasks.find((t) => t.id === child.id),
      ).toMatchObject({
        daily_urgency: "immediate",
        show_on_timeline: true,
        assigned_by: "Manager",
      });
      await store.saveTask({ ...child, status: "completed" });
      saved = (await store.load()).tasks.find((t) => t.id === root.id)!;
      const first = saved.actual_end;
      expect(saved.completed_at).toBe(now.toISOString());
      vi.setSystemTime(addDays(now, 1));
      await store.saveTask({ ...child, status: "in_progress" });
      saved = (await store.load()).tasks.find((t) => t.id === root.id)!;
      expect(saved.completed_at).toBeNull();
      expect(saved.actual_end).toBe(first);
      await store.saveTask({ ...child, status: "completed" });
      saved = (await store.load()).tasks.find((t) => t.id === root.id)!;
      expect(saved.completed_at).toBe(addDays(now, 1).toISOString());
      expect(saved.actual_end).toBe(first);
      expect(
        dailyGroup(saved, (await store.load()).tasks, addDays(now, 1)),
      ).toBe("completed");
      await expect(
        store.saveTask({ ...saved, task_kind: "project", daily_urgency: null }),
      ).rejects.toThrow(/類型/);
      expect(validateTask({ ...root, daily_urgency: null })).toMatch(/急迫/);
      expect(
        validateTask({
          ...newTask(),
          title: "Invalid",
          show_on_timeline: false,
        }),
      ).toMatch(/時間軸/);
      await store.deleteTask(root.id);
      expect(
        (await store.load()).tasks.some(
          (t) => t.id === root.id || t.parent_id === root.id,
        ),
      ).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
