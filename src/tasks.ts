import { getISOWeek, getISOWeekYear } from "date-fns";
import type { Task } from "./types";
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
    return {
      ...t,
      progress,
      status:
        progress < 100 &&
        t.status === "completed" &&
        childrenOf(tasks, t.id).length
          ? "in_progress"
          : t.status,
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
