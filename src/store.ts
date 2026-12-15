import { createClient } from "@supabase/supabase-js";
import { addDays, format, startOfDay } from "date-fns";
import type {
  Assignee,
  DailyPlan,
  FixedEvent,
  Project,
  Snapshot,
  Store,
  Task,
  TaskUpdate,
} from "./types";
import { newTask, validateTask } from "./time";
import { newProject, validateProject } from "./project";
import { childrenOf, normalizeProgress, validateHierarchy } from "./tasks";
import { newDailyTask } from "./daily";
import { defaultPlan, validateFixedEvent, validatePlan } from "./planner";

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
      readTable<Task>("tasks", "planned_end"),
      readTable<TaskUpdate>("task_updates", "created_at", false),
      readTable<DailyPlan>("daily_plans", "id"),
      readTable<FixedEvent>("fixed_events", "date"),
    ]);
    return {
      projects: result[0],
      assignees: result[1],
      tasks: result[2],
      updates: result[3],
      dailyPlans: result[4],
      fixedEvents: result[5],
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
  async saveDailyPlan(task, plan, updateTask = true) {
    validatePlan(plan);
    if (updateTask) {
      const error = validateTask(task);
      if (error) throw new Error(error);
    }
    check(
      (
        await supabase!.rpc("save_daily_plan", {
          task_data: task,
          plan_data: plan,
          update_task: updateTask,
        })
      ).error,
    );
  },
  async saveFixedEvent(event, previous) {
    const rows = previous ? [event, previous] : [event];
    rows.forEach(validateFixedEvent);
    // Send only editable fields (not owner_id returned by select).
    check(
      (
        await supabase!
          .from("fixed_events")
          .upsert(
            rows.map(
              ({
                id,
                title,
                date,
                start_minute,
                end_minute,
                note,
                weekdays,
                repeat_until,
                exceptions,
              }) => ({
                id,
                title,
                date,
                start_minute,
                end_minute,
                note,
                weekdays,
                repeat_until,
                exceptions,
              }),
            ),
          )
      ).error,
    );
  },
  async deleteFixedEvent(id) {
    check((await supabase!.from("fixed_events").delete().eq("id", id)).error);
  },
  async saveProject(project) {
    const error = validateProject(project);
    if (error) throw new Error(error);
    check((await supabase!.from("projects").upsert(project)).error);
  },
  async saveAssignee(assignee) {
    check((await supabase!.from("assignees").upsert(assignee)).error);
  },
  async moveTaskProject(id, projectId, expectedProject) {
    check(
      (
        await supabase!.rpc("move_task_project", {
          task_uuid: id,
          target_project: projectId,
          expected_project: expectedProject,
        })
      ).error,
    );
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
      avatar: "person",
      avatar_color: "#285f99",
    },
    {
      id: crypto.randomUUID(),
      name: "工程同事",
      kind: "colleague" as const,
      archived: false,
      avatar: "cat",
      avatar_color: "#24675b",
    },
    {
      id: crypto.randomUUID(),
      name: "設備廠商",
      kind: "vendor" as const,
      archived: false,
      avatar: "bot",
      avatar_color: "#815a24",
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
    ["編寫腳本", 3, 0, -1, 8, "in_progress", 0],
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
  const script = data.tasks.find((t) => t.title === "編寫腳本")!;
  [
    "錄製畫面",
    "分析畫面截圖",
    "確認參數",
    "確認異常流程",
    "畫出架構圖",
    "畫出完整分支",
  ].forEach((title, i) => {
    data.tasks.push({
      ...newTask(),
      title,
      parent_id: script.id,
      project_id: script.project_id,
      assignee_id: assignees[i % assignees.length].id,
      planned_start: addDays(today, i - 1).toISOString(),
      planned_end: addDays(today, i + 1).toISOString(),
      status:
        i < 2
          ? "completed"
          : i === 2
            ? "in_progress"
            : i === 3
              ? "waiting"
              : "not_started",
    });
  });
  const immediate = {
    ...newDailyTask("確認設備異常回報", "immediate", today, "17:00"),
    assignee_id: assignees[0].id,
    assigned_by: "現場同事",
    health_status: "in_progress" as const,
  };
  const daily = {
    ...newDailyTask("整理今日交辦資料", "today", today),
    assignee_id: assignees[0].id,
    assigned_by: "主管",
  };
  data.tasks.push(
    immediate,
    daily,
    {
      ...newDailyTask("收集資料", "today", today, "", daily),
      status: "completed",
      health_status: "on_track",
    },
    {
      ...newDailyTask("彙整重點", "today", today, "", daily),
      health_status: "in_progress",
    },
    {
      ...newDailyTask("跟進昨日臨時交辦", "today", addDays(today, -1), "17:00"),
      health_status: "solution_pending",
      assigned_by: "主管",
    },
  );
  data.tasks = settleDemoTasks(data.tasks, []);
  data.dailyPlans = data.tasks
    .filter((task) => task.task_kind === "daily" && task.status !== "completed")
    .map((task, index) => {
      const estimate = [15, 45, 60, 25][index % 4];
      return {
        ...defaultPlan(task),
        estimate_minutes: estimate,
        remaining_minutes: estimate,
      };
    });
  data.fixedEvents = [
    {
      id: crypto.randomUUID(),
      title: "設備例會（示範）",
      date: format(today, "yyyy-MM-dd"),
      start_minute: 900,
      end_minute: 960,
      note: "",
      weekdays: [4],
      repeat_until: null,
      exceptions: {},
    },
  ];
  return {
    async load() {
      return structuredClone(data);
    },
    async saveTask(task, update = "") {
      const old = data.tasks.find((t) => t.id === task.id);
      if (old && old.parent_id !== task.parent_id)
        throw new Error("不能變更子任務的主工作");
      const parent = data.tasks.find((t) => t.id === task.parent_id);
      const saved = {
        ...task,
        task_kind:
          parent?.task_kind || task.task_kind || old?.task_kind || "project",
        daily_urgency: parent
          ? parent.daily_urgency
          : (task.daily_urgency ?? old?.daily_urgency ?? null),
        show_on_timeline: parent
          ? parent.show_on_timeline
          : (task.show_on_timeline ?? old?.show_on_timeline ?? true),
        assigned_by: parent
          ? parent.assigned_by
          : (task.assigned_by ?? old?.assigned_by ?? ""),
        created_at: old?.created_at || new Date().toISOString(),
        health_status:
          task.health_status === undefined
            ? (old?.health_status ?? null)
            : task.health_status,
        project_id: parent
          ? parent.project_id
          : old
            ? old.project_id
            : task.project_id,
        actual_start: old?.actual_start || null,
        actual_end: old?.actual_end || null,
        notes: old?.notes || "",
        latest_update: old?.latest_update || "",
        estimated_hours: old?.estimated_hours || 0,
        updated_at: new Date().toISOString(),
      };
      if (old && saved.task_kind !== old.task_kind)
        throw new Error("任務類型不能變更，請使用時間軸顯示或專案歸屬設定");
      const error = validateTask(saved);
      if (error) throw new Error(error);
      const hierarchyError = validateHierarchy(saved, data.tasks);
      if (hierarchyError) throw new Error(hierarchyError);
      const next = [saved, ...data.tasks.filter((t) => t.id !== task.id)].map(
        (t) =>
          t.parent_id === saved.id
            ? {
                ...t,
                task_kind: saved.task_kind,
                daily_urgency: saved.daily_urgency,
                show_on_timeline: saved.show_on_timeline,
                assigned_by: saved.assigned_by,
              }
            : t,
      );
      data.tasks = settleDemoTasks(next, data.tasks);
      data.updates.unshift({
        id: crypto.randomUUID(),
        task_id: task.id,
        body: update || (old ? "工作資料已更新" : "建立工作"),
        created_at: saved.updated_at,
      });
    },
    async deleteTask(id) {
      const ids = new Set([id, ...childrenOf(data.tasks, id).map((t) => t.id)]);
      data = {
        ...data,
        tasks: settleDemoTasks(
          data.tasks.filter((t) => !ids.has(t.id)),
          data.tasks,
        ),
        updates: data.updates.filter((u) => !ids.has(u.task_id)),
        dailyPlans: data.dailyPlans?.filter((plan) => !ids.has(plan.id)),
      };
    },
    async saveDailyPlan(task, plan, updateTask = true) {
      validatePlan(plan);
      if (task.task_kind !== "daily" || plan.id !== task.id)
        throw new Error("僅適用每日任務");
      if (
        plan.dispatcher_id &&
        !data.assignees.some((owner) => owner.id === plan.dispatcher_id)
      )
        throw new Error("找不到指派人");
      if (updateTask) await this.saveTask(task);
      if (
        !data.tasks.some(
          (item) => item.id === task.id && item.task_kind === "daily",
        )
      )
        throw new Error("找不到每日任務");
      data.dailyPlans = [
        structuredClone(plan),
        ...(data.dailyPlans ?? []).filter((item) => item.id !== plan.id),
      ];
    },
    async saveFixedEvent(event, previous) {
      const rows = previous ? [event, previous] : [event];
      rows.forEach(validateFixedEvent);
      data.fixedEvents = [
        ...structuredClone(rows),
        ...(data.fixedEvents ?? []).filter(
          (item) => !rows.some((row) => row.id === item.id),
        ),
      ];
    },
    async deleteFixedEvent(id) {
      data.fixedEvents = data.fixedEvents?.filter((event) => event.id !== id);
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
    async moveTaskProject(id, projectId, expectedProject) {
      const root = data.tasks.find((t) => t.id === id);
      if (!root || root.parent_id)
        throw new Error("請拖曳主工作，子任務會一起移動");
      if (root.project_id !== expectedProject)
        throw new Error("專案已改變，請重新載入");
      if (
        projectId &&
        !data.projects.some((p) => p.id === projectId && !p.archived)
      )
        throw new Error("目標專案不存在或已封存");
      data.tasks = data.tasks.map((t) =>
        t.id === id || t.parent_id === id
          ? {
              ...t,
              project_id: projectId,
              updated_at: new Date().toISOString(),
            }
          : t,
      );
    },
  };
}

function settleDemoTasks(tasks: Task[], before: Task[]): Task[] {
  const previous = new Map(before.map((task) => [task.id, task]));
  const now = new Date().toISOString();
  return normalizeProgress(tasks).map((task) => {
    const old = previous.get(task.id);
    const changed =
      old &&
      (old.status !== task.status ||
        old.health_status !== task.health_status ||
        old.progress !== task.progress);
    return {
      ...task,
      updated_at: changed ? now : task.updated_at,
      completed_at:
        task.status === "completed"
          ? old?.status === "completed"
            ? old.completed_at
            : now
          : null,
      actual_end: task.actual_end || (task.status === "completed" ? now : null),
    };
  });
}
