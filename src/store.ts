import { createClient } from "@supabase/supabase-js";
import { addDays, startOfDay } from "date-fns";
import type {
  Assignee,
  Project,
  Snapshot,
  Store,
  Task,
  TaskUpdate,
} from "./types";
import { newTask, validateTask } from "./time";
import { newProject, validateProject } from "./project";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase =
  url && key
    ? createClient(url, key, { auth: { detectSessionInUrl: true } })
    : null;

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}
async function readTable<T>(
  table: string,
  order: string,
  ascending = true,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const result = await supabase!
      .from(table)
      .select("*")
      .order(order, { ascending })
      .order("id")
      .range(offset, offset + 499);
    check(result.error);
    const page = result.data || [];
    rows.push(...(page as T[]));
    if (page.length < 500) return rows;
  }
}
export const cloudStore: Store = {
  async load() {
    const result = await Promise.all([
      readTable<Project>("projects", "created_at"),
      readTable<Assignee>("assignees", "created_at"),
      readTable<Task>("tasks", "planned_start"),
      readTable<TaskUpdate>("task_updates", "created_at", false),
    ]);
    return {
      projects: result[0],
      assignees: result[1],
      tasks: result[2],
      updates: result[3],
    };
  },
  async saveTask(task, update = "") {
    const error = validateTask(task);
    if (error) throw new Error(error);
    const result = await supabase!.rpc("save_task", {
      task_data: task,
      update_body: update,
    });
    check(result.error);
  },
  async deleteTask(id) {
    check((await supabase!.from("tasks").delete().eq("id", id)).error);
  },
  async saveProject(project) {
    const error = validateProject(project);
    if (error) throw new Error(error);
    check((await supabase!.from("projects").upsert(project)).error);
  },
  async saveAssignee(assignee) {
    check((await supabase!.from("assignees").upsert(assignee)).error);
  },
};

export function createDemoStore(): Store {
  const today = startOfDay(new Date());
  const projectNames = ["RCM", "RPA", "RTM", "T5833", "日常設備管理"];
  const projects = projectNames.map((name, i) => ({
    ...newProject(),
    name,
    color: ["#ededed", "#52a8ff", "#45dec4", "#ffb224", "#a1a1a1"][i],
    dr_stage: ([2, 3, 4, 4, 6] as const)[i],
    dr_status: ([1, 2, 3, 4, 1] as const)[i],
  }));
  const assignees = [
    {
      id: crypto.randomUUID(),
      name: "自己",
      kind: "self" as const,
      archived: false,
    },
    {
      id: crypto.randomUUID(),
      name: "工程同事",
      kind: "colleague" as const,
      archived: false,
    },
    {
      id: crypto.randomUUID(),
      name: "設備廠商",
      kind: "vendor" as const,
      archived: false,
    },
  ];
  const seeds: [
    string,
    number,
    number,
    number,
    number,
    Task["status"],
    number,
  ][] = [
    ["確認系統導入範圍與需求", 0, 0, -5, 3, "in_progress", 65],
    ["追蹤廠商報價與交付時程", 0, 2, -3, 5, "waiting", 35],
    ["建立自動化流程測試案例", 1, 0, 1, 8, "not_started", 0],
    ["驗證資料串接與異常處理", 2, 1, -4, 2, "in_progress", 50],
    ["設備訊息分析工具調整", 3, 0, -6, -1, "blocked", 40],
    ["彙整本週設備維修紀錄", 4, 1, -2, 1, "in_progress", 80],
    ["完成第一階段規格整理", 0, 0, -9, -4, "completed", 100],
    ["安排下階段驗收與測試", 3, 2, 5, 12, "not_started", 0],
  ];
  let data: Snapshot = {
    projects,
    assignees,
    tasks: seeds.map(([title, p, a, start, end, status, progress], i) => ({
      ...newTask(),
      title,
      project_id: projects[p].id,
      assignee_id: assignees[a].id,
      planned_start: addDays(today, start).toISOString(),
      planned_end: addDays(today, end).toISOString(),
      status,
      progress,
      priority: i === 4 ? "urgent" : i === 0 ? "high" : "medium",
      description:
        "這是示範工作，可自由編輯以體驗操作。示範資料不會上傳，重新整理後會重置。",
      latest_update: i === 4 ? "等待廠商提供進一步分析結果" : "",
    })),
    updates: [],
  };
  return {
    async load() {
      return structuredClone(data);
    },
    async saveTask(task, update = "") {
      const error = validateTask(task);
      if (error) throw new Error(error);
      const old = data.tasks.find((t) => t.id === task.id);
      const saved = { ...task, updated_at: new Date().toISOString() };
      data.tasks = [saved, ...data.tasks.filter((t) => t.id !== task.id)];
      data.updates.unshift({
        id: crypto.randomUUID(),
        task_id: task.id,
        body: update || (old ? "工作資料已更新" : "建立工作"),
        created_at: saved.updated_at,
      });
    },
    async deleteTask(id) {
      data = {
        ...data,
        tasks: data.tasks.filter((t) => t.id !== id),
        updates: data.updates.filter((u) => u.task_id !== id),
      };
    },
    async saveProject(project) {
      const error = validateProject(
        project,
        data.projects.find((p) => p.id === project.id),
      );
      if (error) throw new Error(error);
      data.projects = [
        ...data.projects.filter((p) => p.id !== project.id),
        project,
      ];
    },
    async saveAssignee(assignee) {
      data.assignees = [
        ...data.assignees.filter((a) => a.id !== assignee.id),
        assignee,
      ];
    },
  };
}
