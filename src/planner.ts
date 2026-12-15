import {
  addDays,
  differenceInCalendarDays,
  format,
  startOfDay,
} from "date-fns";
import type {
  DailyPlan,
  DeadlineChoice,
  FixedEvent,
  FixedOccurrence,
  Task,
} from "./types";

export const deadlineChoices: Record<DeadlineChoice, string> = {
  today: "今天",
  this_week: "這週結束前",
  immediate: "立刻",
  asap: "越快越好",
  three_days: "3天內",
  next_week: "下週結束前",
  inactive: "待啟動",
};
export const dateKey = (date: Date) => format(date, "yyyy-MM-dd");
export const clockText = (value: number) =>
  `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
export const localDay = (key: string) => new Date(`${key}T00:00:00`);
export const isWeekend = (day: Date) =>
  day.getDay() === 0 || day.getDay() === 6;
const atMinute = (day: Date, value: number) => {
  const date = startOfDay(day);
  date.setMinutes(value);
  return date;
};

export function resolveDeadline(
  choice: DeadlineChoice,
  now: Date,
): string | null {
  if (["immediate", "asap", "inactive"].includes(choice)) return null;
  let day = startOfDay(now);
  if (choice === "three_days") {
    for (let i = 0; ; day = addDays(day, 1)) {
      if (!isWeekend(day) && ++i === 3) break;
    }
  }
  if (choice === "this_week" || choice === "next_week") {
    day = addDays(
      day,
      5 - (day.getDay() || 7) + (choice === "next_week" ? 7 : 0),
    );
    if (choice === "this_week" && isWeekend(now))
      throw new Error("本週五期限已過，請改選其他期限");
  }
  return choice === "today"
    ? new Date(+addDays(day, 1) - 1).toISOString()
    : atMinute(day, 17 * 60).toISOString();
}

export function defaultPlan(task: Task): DailyPlan {
  return {
    id: task.id,
    dispatcher_id: null,
    deadline_choice: task.daily_urgency === "immediate" ? "immediate" : "today",
    due_at: task.planned_end,
    estimate_minutes: null,
    remaining_minutes: null,
    progress_percent: 0,
    completed_parts: 0,
    completed_segments: [],
    paused: false,
    started_at: null,
    note: "",
  };
}

export function effectivePlan(task: Task, saved?: DailyPlan): DailyPlan {
  const plan = saved ?? defaultPlan(task);
  if (task.status !== "completed" && plan.progress_percent === 100)
    return {
      ...plan,
      progress_percent: 0,
      completed_parts: 0,
      remaining_minutes: plan.estimate_minutes,
      started_at: null,
    };
  return plan;
}

export function validatePlan(plan: DailyPlan) {
  const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 60000;
  if (
    !(plan.deadline_choice in deadlineChoices) ||
    (plan.estimate_minutes === null) !== (plan.remaining_minutes === null) ||
    (plan.estimate_minutes !== null &&
      (!valid(plan.estimate_minutes) ||
        (plan.remaining_minutes !== 0 && !valid(plan.remaining_minutes!)) ||
        plan.remaining_minutes! > plan.estimate_minutes)) ||
    !Number.isInteger(plan.progress_percent) ||
    plan.progress_percent < 0 ||
    plan.progress_percent > 100 ||
    !Number.isInteger(plan.completed_parts) ||
    plan.completed_parts < 0 ||
    (plan.due_at && !Number.isFinite(Date.parse(plan.due_at))) ||
    (plan.deadline_choice === "inactive" && plan.due_at) ||
    plan.note.length > 10000
  )
    throw new Error("請檢查期限、進度、備註和預估分鐘數（1–60000）");
}

function validDate(key: string) {
  const date = localDay(key);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    Number.isFinite(+date) &&
    dateKey(date) === key
  );
}
function validOccurrence(event: FixedOccurrence) {
  return (
    typeof event.title === "string" &&
    event.title.trim().length > 0 &&
    event.title.length <= 200 &&
    typeof event.note === "string" &&
    event.note.length <= 10000 &&
    validDate(event.date) &&
    Number.isInteger(event.start_minute) &&
    Number.isInteger(event.end_minute) &&
    event.start_minute >= 0 &&
    event.end_minute <= 1440 &&
    event.end_minute > event.start_minute
  );
}
export function validateFixedEvent(event: FixedEvent) {
  if (
    !validOccurrence(event) ||
    !event.weekdays.every(
      (day) => Number.isInteger(day) && day >= 0 && day <= 6,
    ) ||
    (event.repeat_until &&
      (!validDate(event.repeat_until) || event.repeat_until < event.date)) ||
    Object.entries(event.exceptions).some(
      ([key, item]) =>
        !validDate(key) || (item !== null && !validOccurrence(item)),
    )
  )
    throw new Error("請確認行程名稱、日期和時間；結束時間必須晚於開始時間");
}

export type Occurrence = FixedOccurrence & {
  id: string;
  original: string;
  recurring: boolean;
};
export function occurrencesOn(events: FixedEvent[], day: Date): Occurrence[] {
  const key = dateKey(day);
  const items: Occurrence[] = [];
  for (const event of events) {
    const recurring = event.weekdays.length > 0;
    const add = (item: FixedOccurrence, original: string) =>
      items.push({ ...item, id: event.id, original, recurring });
    if (
      !(key in event.exceptions) &&
      (recurring
        ? key >= event.date &&
          (!event.repeat_until || key <= event.repeat_until) &&
          event.weekdays.includes(day.getDay())
        : key === event.date)
    )
      add({ ...event, date: key }, key);
    for (const [original, item] of Object.entries(event.exceptions)) {
      if (item && item.date === key && validOccurrence(item))
        add(item, original);
    }
  }
  return items.sort(
    (a, b) =>
      a.start_minute - b.start_minute ||
      a.end_minute - b.end_minute ||
      a.id.localeCompare(b.id),
  );
}

export const workBlocks = [
  { id: "am", label: "上午", start: 540, end: 720 },
  { id: "pm", label: "下午", start: 780, end: 1020 },
  { id: "ot", label: "建議加班", start: 1080, end: 1200 },
] as const;
export type WorkBlock = (typeof workBlocks)[number]["id"];
export type Capacity = Partial<Record<WorkBlock, number>>;
type Window = { block: WorkBlock; start: number; end: number };
type Candidate = {
  task: Task;
  plan: DailyPlan;
  remaining: number;
  required: number;
  cutoff: number;
  minutes: Partial<Record<WorkBlock, number>>;
};
const minute = (date: Date) =>
  date.getHours() * 60 +
  date.getMinutes() +
  (date.getSeconds() || date.getMilliseconds() ? 1 : 0);
const total = (items: Window[]) =>
  items.reduce((sum, item) => sum + item.end - item.start, 0);

function windows(
  events: Occurrence[],
  from = 0,
  caps: Capacity = {},
): Window[] {
  return workBlocks.flatMap(({ id, start, end }) => {
    let cursor = Math.max(start, from),
      limit = caps[id] ?? Infinity;
    const result: Window[] = [];
    const add = (stop: number) => {
      const length = Math.min(stop - cursor, limit);
      if (length > 0) {
        result.push({ block: id, start: cursor, end: cursor + length });
        limit -= length;
      }
    };
    for (const event of events) {
      if (event.end_minute <= cursor || event.start_minute >= end) continue;
      add(event.start_minute);
      cursor = Math.max(cursor, event.end_minute);
    }
    add(end);
    return result;
  });
}

export type PlannedPart = {
  task: Task;
  plan: DailyPlan;
  minutes: number;
  index: number;
  count: number;
  from: number;
  to: number;
};
export function scheduleDay(
  tasks: Task[],
  plans: DailyPlan[],
  fixed: FixedEvent[],
  now: Date,
  caps: Capacity = {},
) {
  const start = +startOfDay(now);
  const weekend = isWeekend(now);
  const todayEvents = occurrencesOn(fixed, now);
  const available = windows(todayEvents, minute(now), caps);
  const capacity = workBlocks.map((block) =>
    total(available.filter((item) => item.block === block.id)),
  );
  const byId = new Map(plans.map((plan) => [plan.id, plan]));
  const parentIds = new Set(
    tasks.flatMap((task) => (task.parent_id ? [task.parent_id] : [])),
  );
  const entries = tasks
    .filter((task) => task.task_kind === "daily" && !parentIds.has(task.id))
    .map((task) => ({ task, plan: effectivePlan(task, byId.get(task.id)) }));
  const active = entries.filter(
    ({ task, plan }) =>
      task.status !== "completed" &&
      !plan.paused &&
      plan.deadline_choice !== "inactive",
  );
  const ready: Candidate[] = active.flatMap(({ task, plan }) =>
    plan.remaining_minutes
      ? [
          {
            task,
            plan,
            remaining: plan.remaining_minutes,
            minutes: {},
            required: 0,
            cutoff: Infinity,
          },
        ]
      : [],
  );
  const timestamp = (item: Candidate) =>
    item.plan.due_at ? Date.parse(item.plan.due_at) : Infinity;
  const stable = (a: Candidate, b: Candidate) =>
    timestamp(a) - timestamp(b) || a.task.id.localeCompare(b.task.id);
  const immediate = (item: Candidate) =>
    item.plan.deadline_choice === "immediate";
  const dueToday = (item: Candidate) => timestamp(item) < +addDays(start, 1);
  const freeByDate = new Map<string, Window[]>();
  const futureMinutes = (due: number) => {
    const date = new Date(due);
    const days = differenceInCalendarDays(date, now);
    if (!Number.isFinite(days) || days > 21) return Infinity;
    let free = 0;
    for (let offset = 1; offset <= days; offset++) {
      const day = addDays(now, offset);
      if (isWeekend(day)) continue; // Weekend suggestions are not committed capacity.
      const key = dateKey(day);
      if (!freeByDate.has(key))
        freeByDate.set(key, windows(occurrencesOn(fixed, day)));
      const cutoff = offset === days ? minute(date) : Infinity;
      free += freeByDate
        .get(key)!
        .filter((item) => item.block !== "ot")
        .reduce(
          (sum, item) =>
            sum + Math.max(0, Math.min(item.end, cutoff) - item.start),
          0,
        );
    }
    return free;
  };
  let futureDemand = 0,
    advanceReserved = 0;
  for (const item of [...ready].sort(stable)) {
    if (immediate(item) || dueToday(item)) {
      item.required = item.remaining;
      // For a late/overdue task, still recommend recovery today.
      if (!immediate(item) && timestamp(item) > +now)
        item.cutoff = minute(new Date(timestamp(item)));
    } else if (!weekend && Number.isFinite(timestamp(item))) {
      futureDemand += item.remaining;
      item.required = Math.max(
        0,
        Math.min(
          item.remaining,
          futureDemand - futureMinutes(timestamp(item)) - advanceReserved,
        ),
      );
      advanceReserved += item.required;
    }
  }
  function allocate(
    item: Candidate,
    wanted: number,
    cutoff = Infinity,
    overtime = false,
    onlyBlock?: WorkBlock,
  ) {
    let left = wanted;
    for (const range of available) {
      if (
        !left ||
        (onlyBlock && range.block !== onlyBlock) ||
        (range.block === "ot") !== overtime
      )
        continue;
      const used = Math.min(
        left,
        Math.max(0, Math.min(range.end, cutoff) - range.start),
      );
      range.start += used;
      left -= used;
      item.minutes[range.block] = (item.minutes[range.block] ?? 0) + used;
    }
    item.remaining -= wanted - left;
    return left;
  }
  const required = ready
    .filter((item) => item.required)
    .sort(
      (a, b) =>
        Number(immediate(b)) - Number(immediate(a)) ||
        Number(dueToday(b)) - Number(dueToday(a)) ||
        (Number.isFinite(a.cutoff) || Number.isFinite(b.cutoff)
          ? a.cutoff - b.cutoff
          : 0) ||
        a.required - b.required ||
        stable(a, b),
    );
  const missing: { task: Task; minutes: number; late: boolean }[] = [];
  const firstPass = required
    .filter(immediate)
    .map((item) => ({
      item,
      short: allocate(item, item.required, item.cutoff),
    }));
  // An active piece keeps its current half-day when possible. An immediate
  // interruption can take precedence, and expired windows are never reserved.
  const current = workBlocks.find(
    (block) => minute(now) >= block.start && minute(now) < block.end,
  );
  if (current && current.id !== "ot") {
    for (const item of ready.filter(
      (candidate) => candidate.plan.started_at && !immediate(candidate),
    )) {
      const started = new Date(item.plan.started_at!);
      if (dateKey(started) !== dateKey(now) || minute(started) < current.start)
        continue;
      const reserved =
        item.remaining -
        allocate(item, item.remaining, item.cutoff, false, current.id);
      item.required = Math.max(0, item.required - reserved);
    }
  }
  for (const item of required.filter((candidate) => !immediate(candidate))) {
    firstPass.push({ item, short: allocate(item, item.required, item.cutoff) });
  }
  for (const pass of firstPass) {
    const { item } = pass;
    if (pass.short && (immediate(item) || dueToday(item))) {
      // Use still-free regular time before suggesting overtime. For deadlines
      // inside the overtime window, reserve the on-time portion first.
      if (item.cutoff >= workBlocks[2].start)
        pass.short = allocate(item, pass.short, item.cutoff, true);
    }
  }
  for (const { item, short } of firstPass) {
    let left = short;
    const forced = immediate(item) || dueToday(item);
    const late = forced && left > 0 && item.cutoff < workBlocks[2].end;
    // Deadline misses are surfaced even if the work can be recovered later today.
    if (forced && left) left = allocate(item, left);
    if (forced && left) left = allocate(item, left, Infinity, true);
    if (left || late) missing.push({ task: item.task, minutes: left, late });
  }
  const optional = ready
    .filter((item) => item.remaining)
    .sort(
      (a, b) =>
        Number(!!b.plan.started_at) - Number(!!a.plan.started_at) ||
        Number(b.plan.deadline_choice === "asap") -
          Number(a.plan.deadline_choice === "asap") ||
        a.remaining - b.remaining ||
        stable(a, b),
    );
  const regularFree = () =>
    total(available.filter((item) => item.block !== "ot"));
  for (const item of optional) {
    if (item.remaining <= regularFree() || item.plan.started_at)
      allocate(item, item.remaining);
  }
  const partial = optional.find((item) => item.remaining > 0);
  if (partial) allocate(partial, Math.min(partial.remaining, regularFree()));

  const blocks = workBlocks.map((block, i) => ({
    ...block,
    capacity: capacity[i],
    parts: [] as PlannedPart[],
    events: todayEvents.filter(
      (event) =>
        event.end_minute > block.start && event.start_minute < block.end,
    ),
  }));
  const ordered = [...new Set([...required, ...optional, ...ready])].sort(
    (a, b) =>
      Number(immediate(b)) - Number(immediate(a)) ||
      Number(!!b.plan.started_at) - Number(!!a.plan.started_at),
  );
  for (const item of ordered) {
    const assigned = blocks.filter((block) => item.minutes[block.id]);
    const count =
      item.plan.completed_parts + assigned.length + Number(item.remaining > 0);
    let from = item.plan.progress_percent,
      used = 0;
    assigned.forEach((block, index) => {
      const minutes = item.minutes[block.id]!;
      used += minutes;
      const to = Math.min(
        used === item.plan.remaining_minutes ? 100 : 99,
        item.plan.progress_percent +
          Math.floor(
            ((100 - item.plan.progress_percent) * used) /
              item.plan.remaining_minutes!,
          ),
      );
      block.parts.push({
        task: item.task,
        plan: item.plan,
        minutes,
        index: item.plan.completed_parts + index + 1,
        count,
        from,
        to,
      });
      from = to;
    });
  }
  return {
    blocks,
    missing,
    weekend,
    queued: ready
      .filter((item) => item.remaining > 0)
      .map(({ task, plan, remaining }) => ({ task, plan, remaining })),
    unestimated: active.filter(({ plan }) => !plan.remaining_minutes),
    waiting: entries.filter(
      ({ task, plan }) =>
        task.status !== "completed" &&
        plan.paused &&
        plan.deadline_choice !== "inactive",
    ),
    inactive: entries.filter(
      ({ task, plan }) =>
        task.status !== "completed" && plan.deadline_choice === "inactive",
    ),
    completed: entries.filter(
      ({ task }) =>
        task.status === "completed" &&
        task.completed_at &&
        Date.parse(task.completed_at) >= start &&
        Date.parse(task.completed_at) < +addDays(start, 1),
    ),
    history: entries.filter(
      ({ task }) =>
        task.status === "completed" &&
        (!task.completed_at || Date.parse(task.completed_at) < start),
    ),
  };
}
