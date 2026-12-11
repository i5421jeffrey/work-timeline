import { describe, expect, it } from "vitest";
import { addDays, startOfDay } from "date-fns";
import {
  completeTask,
  dateToX,
  isOverdue,
  newTask,
  shiftDate,
  rescheduleTask,
  timelineStart,
  validateTask,
} from "./time";
import { createDemoStore } from "./store";

describe("task rules", () => {
  it("lets desktop DUE DATE cross the start while carrying the original duration", () => {
    const task = {
      ...newTask(),
      title: "子任務",
      planned_start: "2026-12-11T00:00:00Z",
      planned_end: "2026-12-12T00:00:00Z",
    };
    const changed = rescheduleTask(task, "end", -2, true);
    expect(changed.planned_start).toBe("2026-12-09T00:00:00.000Z");
    expect(changed.planned_end).toBe("2026-12-10T00:00:00.000Z");
    expect(validateTask(changed)).toBeNull();
    expect(task.planned_start).toBe("2026-12-11T00:00:00Z");
    expect(rescheduleTask(task, "end", -2)).toBe(task);
    expect(rescheduleTask(task, "start", 2, true)).toBe(task);
  });
  it("rejects missing title, inverted schedules, invalid actual dates and invalid effort", () => {
    const task = { ...newTask(), title: "測試" };
    expect(validateTask(task)).toBeNull();
    expect(validateTask({ ...task, title: " " })).toBeTruthy();
    expect(
      validateTask({ ...task, planned_end: shiftDate(task.planned_start, -1) }),
    ).toBeTruthy();
    expect(validateTask({ ...task, progress: 101 })).toBeTruthy();
    expect(validateTask({ ...task, estimated_hours: -1 })).toBeTruthy();
    expect(validateTask({ ...task, actual_start: "invalid" })).toBeTruthy();
    expect(
      validateTask({
        ...task,
        actual_start: task.planned_end,
        actual_end: task.planned_start,
      }),
    ).toBeTruthy();
  });
  it("sets completion and excludes completed tasks from overdue", () => {
    const task = { ...newTask(), planned_end: "2020-01-01T00:00:00Z" };
    expect(isOverdue(task, new Date())).toBe(true);
    const completed = completeTask(task);
    expect(completed.progress).toBe(100);
    expect(completed.actual_end).toBeTruthy();
    expect(isOverdue(completed, new Date())).toBe(false);
  });
});
describe("today-centered axis", () => {
  it("centers today consistently and moves unchanged tasks left after midnight", () => {
    const today = startOfDay(new Date(2026, 11, 10));
    const tomorrow = addDays(today, 1),
      taskDate = addDays(today, 5);
    expect(dateToX(today, timelineStart(today), 64)).toBe(365 * 64);
    expect(dateToX(tomorrow, timelineStart(tomorrow), 64)).toBe(365 * 64);
    expect(dateToX(taskDate, timelineStart(tomorrow), 64)).toBe(
      dateToX(taskDate, timelineStart(today), 64) - 64,
    );
    expect(taskDate.getTime()).toBe(addDays(today, 5).getTime());
  });
  it("positions partial days and preserves local time on whole-day moves", () => {
    const start = new Date(2026, 2, 7);
    expect(dateToX(new Date(2026, 2, 8, 12), start, 100)).toBe(150);
    expect(
      new Date(shiftDate(new Date(2026, 2, 7, 9).toISOString(), 2)).getHours(),
    ).toBe(9);
  });
});
describe("demo isolation", () => {
  it("saves edits and notes, deletes history and resets only in a new demo store", async () => {
    const store = createDemoStore(),
      initial = await store.load();
    const task = { ...initial.tasks[0], title: "修改後" };
    await store.saveTask(task, "第一筆進度");
    const saved = await store.load();
    expect(saved.tasks.find((t) => t.id === task.id)?.title).toBe("修改後");
    expect(saved.updates[0].body).toBe("第一筆進度");
    expect(
      (await createDemoStore().load()).tasks.some((t) => t.title === "修改後"),
    ).toBe(false);
    await store.deleteTask(task.id);
    expect(
      (await store.load()).updates.some((u) => u.task_id === task.id),
    ).toBe(false);
    expect((await store.load()).tasks).toHaveLength(initial.tasks.length - 1);
  });
});
