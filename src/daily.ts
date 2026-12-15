import { endOfDay, format, startOfDay } from "date-fns";
import { newTask } from "./time";
import { childrenOf, compareTaskDue, taskState } from "./tasks";
import type { DailyUrgency, Task } from "./types";

export const dailyGroups = [
  { id: "overdue", label: "先前逾期" },
  { id: "immediate", label: "立即處理" },
  { id: "today", label: "今日完成" },
  { id: "waiting", label: "等待／受阻" },
  { id: "completed", label: "已完成" },
] as const;
export type DailyGroup = (typeof dailyGroups)[number]["id"];

export function timelineTasks(tasks: Task[]): Task[] {
  const roots = new Set(
    tasks
      .filter(
        (task) =>
          !task.parent_id &&
          (task.task_kind !== "daily" || task.show_on_timeline),
      )
      .map((task) => task.id),
  );
  return tasks.filter((task) => roots.has(task.parent_id || task.id));
}

export function dailyDeadline(task: Task, tasks: Task[]): number {
  const unfinished = [task, ...childrenOf(tasks, task.id)].filter(
    (item) => item.status !== "completed",
  );
  return Math.min(
    ...(unfinished.length ? unfinished : [task]).map((item) =>
      Date.parse(item.planned_end),
    ),
  );
}

export function dailyGroup(
  task: Task,
  tasks: Task[],
  now: Date,
): DailyGroup | null {
  if (task.parent_id) return null;
  const dayStart = startOfDay(now).getTime(),
    dayEnd = endOfDay(now).getTime();
  if (taskState(task, tasks) === "completed") {
    const completed = task.completed_at ? Date.parse(task.completed_at) : NaN;
    return completed >= dayStart && completed <= dayEnd ? "completed" : null;
  }
  const due = dailyDeadline(task, tasks);
  if (
    due > dayEnd &&
    !(task.task_kind === "daily" && task.daily_urgency === "immediate")
  )
    return null;
  if (due < dayStart) return "overdue";
  const state = taskState(task, tasks);
  if (state === "blocked" || state === "solution_pending") return "waiting";
  return task.daily_urgency === "immediate" ? "immediate" : "today";
}

export function groupedDailyTasks(tasks: Task[], now: Date) {
  return dailyGroups.map((group) => ({
    ...group,
    tasks: tasks
      .filter((task) => dailyGroup(task, tasks, now) === group.id)
      .sort(
        (a, b) =>
          (group.id === "completed"
            ? Date.parse(b.completed_at || "") -
              Date.parse(a.completed_at || "")
            : 0) ||
          (a.daily_urgency === "immediate" ? 0 : 1) -
            (b.daily_urgency === "immediate" ? 0 : 1) ||
          dailyDeadline(a, tasks) - dailyDeadline(b, tasks) ||
          compareTaskDue(a, b),
      ),
  }));
}

export function newDailyTask(
  title: string,
  urgency: DailyUrgency,
  now: Date,
  dueTime = "",
  parent?: Task,
): Task {
  const due = dueTime
    ? new Date(`${format(now, "yyyy-MM-dd")}T${dueTime}:00`)
    : endOfDay(now);
  return {
    ...newTask(),
    title: title.trim(),
    parent_id: parent?.id || null,
    project_id: parent?.project_id || null,
    assignee_id: parent?.assignee_id || null,
    task_kind: parent ? parent.task_kind || "project" : "daily",
    daily_urgency: parent ? parent.daily_urgency : urgency,
    show_on_timeline: parent ? (parent.show_on_timeline ?? true) : false,
    assigned_by: parent?.assigned_by || "",
    planned_start: parent
      ? parent.planned_start
      : startOfDay(now).toISOString(),
    planned_end: parent ? parent.planned_end : due.toISOString(),
  };
}
