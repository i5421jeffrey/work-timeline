export const statuses = {
  not_started: { label: "尚未開始", color: "#a1a1a1" },
  in_progress: { label: "進行中", color: "#52a8ff" },
  waiting: { label: "等待回覆", color: "#ffb224" },
  blocked: { label: "遇到阻礙", color: "#ff6369" },
  completed: { label: "已完成", color: "#45dec4" },
} as const;
export type Status = keyof typeof statuses;
export const taskHealthStatuses = {
  on_track: { symbol: "◎", label: "順利進行", color: "#45dec4" },
  in_progress: { symbol: "○", label: "執行中", color: "#52a8ff" },
  solution_pending: { symbol: "△", label: "方案待決", color: "#ffb224" },
  blocked: { symbol: "×", label: "無方向", color: "#ff6369" },
} as const;
export type TaskHealthStatus = keyof typeof taskHealthStatuses;
export const taskStateOptions = {
  ...taskHealthStatuses,
  completed: { symbol: "✓", label: "已完成", color: "#45dec4" },
} as const;
export type TaskState = keyof typeof taskStateOptions;
export type DailyUrgency = "immediate" | "today";
export type DeadlineChoice =
  | "immediate"
  | "asap"
  | "today"
  | "three_days"
  | "this_week"
  | "next_week"
  | "inactive";
export interface DailyPlan {
  id: string;
  dispatcher_id: string | null;
  deadline_choice: DeadlineChoice;
  due_at: string | null;
  estimate_minutes: number | null;
  remaining_minutes: number | null;
  progress_percent: number;
  completed_parts: number;
  completed_segments: { at: string; minutes: number; percent: number }[];
  paused: boolean;
  started_at: string | null;
  note: string;
}
export interface FixedOccurrence {
  title: string;
  date: string;
  start_minute: number;
  end_minute: number;
  note: string;
}
export interface FixedEvent extends FixedOccurrence {
  id: string;
  weekdays: number[];
  repeat_until: string | null;
  exceptions: Record<string, FixedOccurrence | null>;
}
export const priorities = {
  urgent: "緊急",
  high: "高",
  medium: "中",
  low: "低",
} as const;
export type Priority = keyof typeof priorities;
export type DRStage = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type DRStatus = 1 | 2 | 3 | 4;
export interface Project {
  id: string;
  name: string;
  color: string;
  archived: boolean;
  dr_stage: DRStage | null;
  dr_status: DRStatus | null;
  owner_assignee_id: string | null;
  current_result: string;
  next_action: string;
  target_date: string | null;
  candidate_solutions: string;
  decision_date: string | null;
  gate_approved_at: string | null;
}
export interface Assignee {
  id: string;
  name: string;
  kind: "self" | "colleague" | "vendor";
  archived: boolean;
  avatar: string;
  avatar_color: string;
}
export interface Task {
  id: string;
  title: string;
  parent_id: string | null;
  description: string;
  project_id: string | null;
  assignee_id: string | null;
  planned_start: string;
  planned_end: string;
  actual_start: string | null;
  actual_end: string | null;
  estimated_hours: number;
  priority: Priority;
  status: Status;
  health_status: TaskHealthStatus | null;
  progress: number;
  latest_update: string;
  notes: string;
  updated_at: string;
  created_at: string;
  completed_at: string | null;
  task_kind: "project" | "daily";
  daily_urgency: DailyUrgency | null;
  show_on_timeline: boolean;
  assigned_by: string;
}
export interface TaskUpdate {
  id: string;
  task_id: string;
  body: string;
  created_at: string;
}
export interface Snapshot {
  projects: Project[];
  assignees: Assignee[];
  tasks: Task[];
  updates: TaskUpdate[];
  dailyPlans?: DailyPlan[];
  fixedEvents?: FixedEvent[];
}
export interface Store {
  load(): Promise<Snapshot>;
  saveTask(task: Task, update?: string): Promise<void>;
  deleteTask(id: string): Promise<void>;
  saveDailyPlan(
    task: Task,
    plan: DailyPlan,
    updateTask?: boolean,
  ): Promise<void>;
  saveFixedEvent(event: FixedEvent, previous?: FixedEvent): Promise<void>;
  deleteFixedEvent(id: string): Promise<void>;
  saveProject(project: Project): Promise<void>;
  saveAssignee(assignee: Assignee): Promise<void>;
  moveTaskProject(
    id: string,
    projectId: string | null,
    expectedProject: string | null,
  ): Promise<void>;
}
