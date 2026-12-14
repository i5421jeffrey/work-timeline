import { describe, expect, it } from "vitest";
import { newTask, validateTask } from "./time";
import { taskHealthStatuses } from "./types";
import {
  childrenOf,
  compareTaskDue,
  normalizeProgress,
  applyTaskState,
  statusForHealth,
  taskState,
  toggleTaskCompletion,
  taskProgress,
  validateHierarchy,
  weekLabel,
} from "./tasks";
import { createDemoStore } from "./store";

describe("subtasks and calculated progress", () => {
  it("sorts due dates, not starts, with deterministic ties and family boundaries", () => {
    const root = { ...newTask(), id: "root", title: "Root" };
    const later = {
      ...newTask(),
      id: "b",
      title: "Later",
      parent_id: root.id,
      planned_start: "2026-01-01T00:00:00Z",
      planned_end: "2026-01-20T00:00:00Z",
    };
    const sooner = {
      ...newTask(),
      id: "a",
      title: "Sooner",
      parent_id: root.id,
      planned_start: "2026-01-10T00:00:00Z",
      planned_end: "2026-01-15T00:00:00Z",
    };
    const tied = { ...sooner, id: "c" };
    expect(
      childrenOf([root, later, tied, sooner], root.id).map((t) => t.id),
    ).toEqual(["a", "c", "b"]);
    expect([later, sooner].sort(compareTaskDue)[0]).toBe(sooner);
    expect(
      compareTaskDue(
        { ...sooner, id: "same" },
        { ...sooner, id: "same", planned_end: "2026-01-15T08:00:00+08:00" },
      ),
    ).toBe(0);
  });
  it("uses one state without changing project state and allows child state", async () => {
    const store = createDemoStore();
    const initial = await store.load();
    const root = initial.tasks.find(
      (t) => t.title === "確認系統導入範圍與需求",
    )!;
    expect(root.health_status).toBeNull();
    for (const health of Object.keys(
      taskHealthStatuses,
    ) as (keyof typeof taskHealthStatuses)[]) {
      await store.saveTask({ ...root, health_status: health });
      const snapshot = await store.load();
      expect(snapshot.projects).toEqual(initial.projects);
      expect(snapshot.tasks.find((t) => t.id === root.id)).toMatchObject({
        health_status: health,
        progress: 0,
        status: statusForHealth(health),
      });
    }
    await store.saveTask({
      ...root,
      health_status: "blocked",
      status: "completed",
    });
    expect(
      (await store.load()).tasks.find((t) => t.id === root.id),
    ).toMatchObject({ health_status: "blocked", progress: 100 });
    const child = initial.tasks.find((t) => t.parent_id)!;
    expect(validateTask({ ...child, health_status: "on_track" })).toBeNull();
    expect(
      validateTask({
        ...root,
        health_status: "invalid" as typeof root.health_status,
      }),
    ).toMatch(/無效/);
  });
  it("averages child completion, preserves dates and automatically completes/reopens parents", () => {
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
    expect(allDone[0].status).toBe("completed");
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
  it("takes the worst unfinished child, all-on-track is on-track, and completed children are excluded", () => {
    const root = { ...newTask(), title: "Parent" };
    const a = { ...newTask(), title: "A", parent_id: root.id };
    const b = { ...newTask(), title: "B", parent_id: root.id };
    for (const health of Object.keys(
      taskHealthStatuses,
    ) as (keyof typeof taskHealthStatuses)[]) {
      expect(
        taskState(root, [
          root,
          applyTaskState(a, "on_track"),
          applyTaskState(b, health),
        ]),
      ).toBe(health);
    }
    const doneBlocked = applyTaskState(
      applyTaskState(b, "blocked"),
      "completed",
    );
    expect(
      taskState(root, [root, applyTaskState(a, "on_track"), doneBlocked]),
    ).toBe("on_track");
    expect(
      taskState(root, [root, applyTaskState(a, "completed"), doneBlocked]),
    ).toBe("completed");
    expect(
      taskState(root, [root, a, applyTaskState(b, "on_track")]),
    ).toBeNull();
    expect(taskState(root, [root, a, applyTaskState(b, "blocked")])).toBe(
      "blocked",
    );
    expect(toggleTaskCompletion(doneBlocked)).toMatchObject({
      status: "blocked",
      health_status: "blocked",
    });
  });
  it("never guesses legacy leaf state and does not confuse rounded 100% with completion", () => {
    const root = { ...newTask(), title: "Parent", status: "waiting" as const };
    expect(taskState(root, [root])).toBeNull();
    const kids = Array.from({ length: 201 }, (_, index) =>
      applyTaskState(
        { ...newTask(), title: `${index}`, parent_id: root.id },
        index === 0 ? "blocked" : "completed",
      ),
    );
    const normalized = normalizeProgress([root, ...kids])[0];
    expect(normalized.progress).toBe(100);
    expect(normalized.status).toBe("blocked");
    expect(normalized.health_status).toBe("blocked");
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
