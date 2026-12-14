import { getISOWeek, getISOWeekYear } from "date-fns";
import type { Status, Task, TaskHealthStatus, TaskState } from "./types";
export const healthPriority: TaskHealthStatus[] = [
  "on_track",
  "in_progress",
  "solution_pending",
  "blocked",
];
export const statusForHealth = (health: TaskHealthStatus): Status =>
  health === "blocked"
    ? "blocked"
    : health === "solution_pending"
      ? "waiting"
      : "in_progress";

export function leafTaskState(task: Task): TaskState | null {
  return task.status === "completed"
    ? "completed"
    : (task.health_status ?? null);
}
export function taskState(task: Task, tasks: Task[]): TaskState | null {
  const children = childrenOf(tasks, task.id);
  if (!children.length) return leafTaskState(task);
  const unfinished = children.filter((t) => t.status !== "completed");
  if (!unfinished.length) return "completed";
  const states = unfinished.map((t) => t.health_status);
  // Unknown legacy state must not be guessed to be "on track".
  if (states.includes("blocked")) return "blocked";
  if (states.some((state) => state == null)) return null;
  return (
    [...healthPriority].reverse().find((state) => states.includes(state)) ??
    null
  );
}
export function applyTaskState(task: Task, state: TaskState): Task {
  if (state === "completed") return { ...task, status: "completed" };
  return { ...task, health_status: state, status: statusForHealth(state) };
}
export function toggleTaskCompletion(task: Task): Task {
  return task.status !== "completed"
    ? applyTaskState(task, "completed")
    : {
        ...task,
        status: task.health_status
          ? statusForHealth(task.health_status)
          : "not_started",
      };
}
export const compareTaskDue = (a: Task, b: Task) =>
  Date.parse(a.planned_end) - Date.parse(b.planned_end) ||
  a.id.localeCompare(b.id);

export function childrenOf(tasks: Task[], id: string) {
  return tasks.filter((t) => t.parent_id === id).sort(compareTaskDue);
}
export function taskProgress(task: Task, tasks: Task[]): number {
  const children = childrenOf(tasks, task.id);
  if (!children.length) return task.status === "completed" ? 100 : 0;
  return Math.round(
    children.reduce((sum, t) => sum + (t.status === "completed" ? 100 : 0), 0) /
      children.length,
  );
}
export function normalizeProgress(tasks: Task[]): Task[] {
  return tasks.map((t) => {
    const progress = taskProgress(t, tasks);
    const children = childrenOf(tasks, t.id);
    const state = children.length ? taskState(t, tasks) : leafTaskState(t);
    return {
      ...t,
      progress,
      status: children.length
        ? state === "completed"
          ? "completed"
          : state
            ? statusForHealth(state)
            : "in_progress"
        : t.status === "completed"
          ? "completed"
          : t.health_status
            ? statusForHealth(t.health_status)
            : t.status,
      health_status: children.length
        ? state === "completed"
          ? null
          : state
        : t.health_status,
    };
  });
}
export function weekLabel(date: Date) {
  return `${getISOWeekYear(date)} W${String(getISOWeek(date)).padStart(2, "0")}`;
}
export function validateHierarchy(task: Task, tasks: Task[]): string | null {
  if (!task.parent_id) return null;
  const parent = tasks.find((t) => t.id === task.parent_id);
  if (!parent || parent.parent_id || parent.id === task.id)
    return "子任務只能隸屬一個主工作";
  if (task.project_id !== parent.project_id)
    return "子任務必須與主工作同屬專案";
  if (tasks.some((t) => t.parent_id === task.id))
    return "主工作已有子任務，不能轉為子任務";
  return null;
}
