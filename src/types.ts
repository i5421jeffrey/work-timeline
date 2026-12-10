export const statuses = {
  not_started: { label: "尚未開始", color: "#858791" },
  in_progress: { label: "進行中", color: "#8b85f5" },
  waiting: { label: "等待回覆", color: "#d6ae62" },
  blocked: { label: "遇到阻礙", color: "#e57883" },
  completed: { label: "已完成", color: "#66bba0" },
} as const;
export type Status = keyof typeof statuses;
export const priorities = {
  urgent: "緊急",
  high: "高",
  medium: "中",
  low: "低",
} as const;
export type Priority = keyof typeof priorities;
export interface Project {
  id: string;
  name: string;
  color: string;
  archived: boolean;
}
export interface Assignee {
  id: string;
  name: string;
  kind: "self" | "colleague" | "vendor";
  archived: boolean;
}
export interface Task {
  id: string;
  title: string;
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
  progress: number;
  latest_update: string;
  notes: string;
  updated_at: string;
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
}
export interface Store {
  load(): Promise<Snapshot>;
  saveTask(task: Task, update?: string): Promise<void>;
  deleteTask(id: string): Promise<void>;
  saveProject(project: Project): Promise<void>;
  saveAssignee(assignee: Assignee): Promise<void>;
}
