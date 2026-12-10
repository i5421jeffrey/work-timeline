import { describe, expect, it } from "vitest";
import { newTask } from "./time";
import {
  childrenOf,
  normalizeProgress,
  taskProgress,
  validateHierarchy,
  weekLabel,
} from "./tasks";
import { createDemoStore } from "./store";

describe("subtasks and calculated progress", () => {
  it("averages child completion, leaves project health and dates alone, never auto-closes", () => {
    const parent = {
      ...newTask(),
      title: "編寫腳本",
      status: "in_progress" as const,
    };
    const children = Array.from({ length: 6 }, (_, i) => ({
      ...newTask(),
      title: `子任務${i}`,
      parent_id: parent.id,
      status: i < 2 ? ("completed" as const) : ("not_started" as const),
    }));
    const tasks = [parent, ...children];
    expect(taskProgress(parent, tasks)).toBe(33);
    const allDone = normalizeProgress([
      parent,
      ...children.map((t) => ({ ...t, status: "completed" as const })),
    ]);
    expect(allDone[0].progress).toBe(100);
    expect(allDone[0].status).toBe("in_progress");
    expect(allDone[0].planned_start).toBe(parent.planned_start);
    expect(allDone[0].planned_end).toBe(parent.planned_end);
    expect(taskProgress(parent, [parent])).toBe(0);
    expect(taskProgress({ ...parent, status: "completed" }, [parent])).toBe(
      100,
    );
    expect(
      normalizeProgress([{ ...parent, status: "completed" }, ...children])[0]
        .status,
    ).toBe("in_progress");
  });
  it("validates same-project direct children and prevents cycles/nesting", () => {
    const parent = { ...newTask(), title: "主工作", project_id: "project" };
    const child = {
      ...newTask(),
      title: "子任務",
      parent_id: parent.id,
      project_id: "project",
    };
    expect(validateHierarchy(child, [parent])).toBeNull();
    expect(
      validateHierarchy({ ...child, project_id: null }, [parent]),
    ).toBeTruthy();
    expect(
      validateHierarchy({ ...child, parent_id: child.id }, [parent, child]),
    ).toBeTruthy();
    expect(
      validateHierarchy({ ...newTask(), parent_id: child.id }, [parent, child]),
    ).toBeTruthy();
  });
  it("moves a family atomically, checks stale undo, preserves fields and cascades deletion", async () => {
    const store = createDemoStore(),
      initial = await store.load(),
      parent = initial.tasks.find((t) => t.title === "編寫腳本")!;
    const children = childrenOf(initial.tasks, parent.id),
      target = initial.projects.find((p) => p.id !== parent.project_id)!;
    expect(children).toHaveLength(6);
    await store.moveTaskProject(parent.id, target.id, parent.project_id);
    const moved = await store.load();
    for (const old of [parent, ...children]) {
      const saved = moved.tasks.find((t) => t.id === old.id)!;
      expect(saved.project_id).toBe(target.id);
      for (const key of [
        "planned_start",
        "planned_end",
        "assignee_id",
        "status",
        "progress",
        "description",
      ] as const)
        expect(saved[key]).toBe(old[key]);
    }
    await expect(
      store.moveTaskProject(parent.id, null, parent.project_id),
    ).rejects.toThrow(/改變/);
    await expect(
      store.moveTaskProject(children[0].id, null, target.id),
    ).rejects.toThrow(/主工作/);
    await store.moveTaskProject(parent.id, parent.project_id, target.id);
    await store.deleteTask(children[0].id);
    expect(
      (await store.load()).tasks.find((t) => t.id === parent.id)?.progress,
    ).toBe(20);
    await store.deleteTask(parent.id);
    expect(
      (await store.load()).tasks.some(
        (t) => t.id === parent.id || t.parent_id === parent.id,
      ),
    ).toBe(false);
  });
});
describe("ISO week labels", () => {
  it("uses the week year and Monday boundary across calendar years", () => {
    expect(weekLabel(new Date(2021, 0, 1))).toBe("2020 W53");
    expect(weekLabel(new Date(2024, 11, 30))).toBe("2025 W01");
    expect(weekLabel(new Date(2026, 0, 4))).toBe("2026 W01");
    expect(weekLabel(new Date(2026, 0, 5))).toBe("2026 W02");
  });
});
