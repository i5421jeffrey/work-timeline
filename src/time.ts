import {
  addDays,
  differenceInCalendarDays,
  format,
  startOfDay,
} from "date-fns";
import type { Task } from "./types";
import { taskHealthStatuses } from "./types";

export const ROW_HEIGHT = 60;
export const DAYS = 731;
export const dateLabel = (value: string | Date) =>
  format(new Date(value), "MM/dd HH:mm");
export const inputDate = (value: string | null) =>
  value ? format(new Date(value), "yyyy-MM-dd'T'HH:mm") : "";
export function timelineStart(today: Date) {
  return addDays(startOfDay(today), -365);
}
export function dateToX(value: Date | string, start: Date, dayWidth: number) {
  const date = new Date(value);
  // Calendar-day positions, not elapsed 24h intervals: stable through DST.
  const fraction = (date.getHours() * 60 + date.getMinutes()) / 1440;
  return (differenceInCalendarDays(date, start) + fraction) * dayWidth;
}
export function shiftDate(value: string, days: number) {
  return addDays(new Date(value), days).toISOString();
}
export function rescheduleTask(
  task: Task,
  mode: "move" | "start" | "end",
  days: number,
  carryStart = false,
): Task {
  const result = { ...task };
  if (mode !== "end")
    result.planned_start = shiftDate(task.planned_start, days);
  if (mode !== "start") result.planned_end = shiftDate(task.planned_end, days);
  if (Date.parse(result.planned_end) < Date.parse(result.planned_start)) {
    if (mode !== "end" || !carryStart) return task;
    // Crossing the original start carries the whole original period backwards.
    result.planned_start = shiftDate(task.planned_start, days);
  }
  return result;
}
export function isOverdue(task: Task, now: Date) {
  return (
    task.status !== "completed" &&
    new Date(task.planned_end).getTime() < now.getTime()
  );
}
export function setTaskDeadline(task: Task, value: string): Task {
  const end = new Date(value).getTime();
  if (!Number.isFinite(end)) throw new Error("請填寫有效的期限");
  const start = Date.parse(task.planned_start),
    previousEnd = Date.parse(task.planned_end);
  return {
    ...task,
    planned_end: new Date(end).toISOString(),
    planned_start:
      end < start
        ? new Date(start + end - previousEnd).toISOString()
        : task.planned_start,
  };
}
export function validateTask(task: Task): string | null {
  if (!task.title.trim()) return "請填寫工作名稱";
  if (
    task.health_status != null &&
    !Object.hasOwn(taskHealthStatuses, task.health_status)
  )
    return "主工作狀態無效";
  const kind = task.task_kind ?? "project";
  if (!["project", "daily"].includes(kind)) return "任務類型無效";
  if (
    kind === "daily" &&
    !["immediate", "today"].includes(task.daily_urgency || "")
  )
    return "請選擇每日任務的急迫程度";
  if (kind === "project" && task.daily_urgency != null)
    return "專案工作不使用每日急迫程度";
  if (kind === "project" && task.show_on_timeline === false)
    return "專案工作須顯示於時間軸";
  if ((task.assigned_by || "").length > 120) return "交辦人名稱請勿超過 120 字";
  const start = new Date(task.planned_start).getTime(),
    end = new Date(task.planned_end).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end))
    return "請填寫有效的預計起訖時間";
  if (end < start) return "預計完成時間不得早於開始時間";
  if (task.actual_start && !Number.isFinite(Date.parse(task.actual_start)))
    return "實際開始時間無效";
  if (task.actual_end && !Number.isFinite(Date.parse(task.actual_end)))
    return "實際完成時間無效";
  if (
    task.actual_start &&
    task.actual_end &&
    new Date(task.actual_end) < new Date(task.actual_start)
  )
    return "實際完成時間不得早於實際開始時間";
  if (
    !Number.isFinite(task.progress) ||
    task.progress < 0 ||
    task.progress > 100
  )
    return "完成度須介於 0 到 100";
  if (!Number.isFinite(task.estimated_hours) || task.estimated_hours < 0)
    return "預估工時不得為負數";
  return null;
}
export function completeTask(task: Task): Task {
  return {
    ...task,
    status: "completed",
    progress: 100,
    actual_end: task.actual_end || new Date().toISOString(),
  };
}
export function newTask(): Task {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  return {
    id: crypto.randomUUID(),
    parent_id: null,
    title: "",
    description: "",
    project_id: null,
    assignee_id: null,
    planned_start: start.toISOString(),
    planned_end: addDays(start, 1).toISOString(),
    actual_start: null,
    actual_end: null,
    estimated_hours: 0,
    priority: "medium",
    status: "not_started",
    health_status: null,
    progress: 0,
    latest_update: "",
    notes: "",
    updated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    completed_at: null,
    task_kind: "project",
    daily_urgency: null,
    show_on_timeline: true,
    assigned_by: "",
  };
}
