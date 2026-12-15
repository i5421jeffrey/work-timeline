import { describe, expect, it } from "vitest";
import { newDailyTask } from "./daily";
import {
  clockText,
  dateKey,
  defaultPlan,
  occurrencesOn,
  resolveDeadline,
  scheduleDay,
} from "./planner";
import type { DeadlineChoice, FixedEvent } from "./types";

const thursday = new Date(2026, 11, 17, 9);
const create = (
  title: string,
  minutes: number,
  choice: DeadlineChoice = "asap",
  now = thursday,
) => {
  const task = newDailyTask(title, "today", now);
  return {
    task,
    plan: {
      ...defaultPlan(task),
      deadline_choice: choice,
      due_at: resolveDeadline(choice, now),
      remaining_minutes: minutes,
      estimate_minutes: minutes,
    },
  };
};
const arrange = (
  items: ReturnType<typeof create>[],
  events: FixedEvent[] = [],
  now = thursday,
  caps = {},
) =>
  scheduleDay(
    items.map((item) => item.task),
    items.map((item) => item.plan),
    events,
    now,
    caps,
  );
const weekly: FixedEvent = {
  id: "weekly",
  title: "週會",
  date: "2026-12-14",
  start_minute: 900,
  end_minute: 960,
  note: "",
  weekdays: [4],
  repeat_until: null,
  exceptions: {},
};

describe("daily planner", () => {
  it("uses local Friday and three working days, without treating the weekend as committed capacity", () => {
    const three = (date: Date) => {
      const due = new Date(resolveDeadline("three_days", date)!);
      return `${dateKey(due)} ${clockText(due.getHours() * 60)}`;
    };
    expect(three(thursday)).toBe("2026-12-21 17:00");
    expect(three(new Date(2026, 11, 18, 11))).toBe("2026-12-22 17:00");
    expect(three(new Date(2026, 11, 19, 11))).toBe("2026-12-23 17:00");
    expect(new Date(resolveDeadline("this_week", thursday)!)).toEqual(
      new Date(2026, 11, 18, 17),
    );
    expect(new Date(resolveDeadline("next_week", thursday)!)).toEqual(
      new Date(2026, 11, 25, 17),
    );
    expect(() =>
      resolveDeadline("this_week", new Date(2026, 11, 19)),
    ).toThrow();
    expect(resolveDeadline("inactive", thursday)).toBeNull();
  });
  it("subtracts overlapping meetings once, clips them to work windows, and excludes elapsed time", () => {
    const other: FixedEvent = {
      ...weekly,
      id: "one-off",
      date: "2026-12-17",
      weekdays: [],
      start_minute: 930,
      end_minute: 990,
    };
    const lunch: FixedEvent = {
      ...other,
      id: "lunch",
      start_minute: 690,
      end_minute: 810,
    };
    const result = arrange(
      [],
      [weekly, other, lunch],
      new Date(2026, 11, 17, 11),
    );
    expect(result.blocks.map(({ capacity }) => capacity)).toEqual([
      30, 120, 120,
    ]);
    expect(
      arrange([], [], new Date(2026, 11, 17, 14), { pm: 45 }).blocks.map(
        ({ capacity }) => capacity,
      ),
    ).toEqual([0, 45, 120]);
  });
  it("applies single-instance exceptions without changing the recurring Thursday series", () => {
    const shifted = {
      ...weekly,
      exceptions: {
        "2026-12-17": { ...weekly, title: "改週五", date: "2026-12-18" },
        "2026-12-24": null,
      },
    };
    expect(occurrencesOn([shifted], thursday)).toEqual([]);
    expect(occurrencesOn([shifted], new Date(2026, 11, 18))[0]).toMatchObject({
      original: "2026-12-17",
      title: "改週五",
    });
    expect(occurrencesOn([shifted], new Date(2026, 11, 24))).toEqual([]);
    expect(occurrencesOn([shifted], new Date(2026, 11, 31))).toHaveLength(1);
  });
  it("maximizes complete same-priority work before using spare normal minutes to start long work", () => {
    const items = [
      create("Large", 55),
      create("One", 20),
      create("Two", 25),
      create("Three", 25),
    ];
    const { blocks, queued } = arrange(items, [], thursday, { am: 80, pm: 0 });
    expect(
      blocks[0].parts.map(({ task, minutes }) => [task.title, minutes]),
    ).toEqual([
      ["One", 20],
      expect.arrayContaining([expect.stringMatching(/Two|Three/), 25]),
      expect.arrayContaining([expect.stringMatching(/Two|Three/), 25]),
      ["Large", 10],
    ]);
    expect(queued.map(({ remaining }) => remaining)).toEqual([45]);
    expect(blocks[2].parts).toEqual([]);
  });
  it("reserves immediate work first and offers only must-do work as overtime with clear shortfalls", () => {
    const items = [
      create("Optional", 5),
      create("Urgent", 20, "immediate"),
      create("Required", 180, "today"),
    ];
    const { blocks, missing } = arrange(items, [], thursday, {
      am: 20,
      pm: 40,
    });
    expect(blocks[0].parts.map((part) => part.task.title)).toEqual(["Urgent"]);
    expect(blocks[1].parts[0]).toMatchObject({
      minutes: 40,
      task: { title: "Required" },
    });
    expect(blocks[2].parts[0]).toMatchObject({
      minutes: 120,
      task: { title: "Required" },
    });
    expect(missing).toEqual([
      { task: items[2].task, minutes: 20, late: false },
    ]);
  });
  it("reserves future work early if tomorrow is packed and doesn't call after-cutoff recovery on time", () => {
    const work = create("Due Friday", 120, "this_week");
    const friday: FixedEvent = {
      ...weekly,
      id: "blocked-friday",
      weekdays: [],
      date: "2026-12-18",
      start_minute: 540,
      end_minute: 990,
    };
    const result = arrange([work], [friday], thursday, { am: 95, pm: 0 });
    expect(result.blocks[0].parts[0].minutes).toBe(95);
    expect(result.blocks[2].parts).toHaveLength(0);
    const dayOf = arrange([work], [friday], new Date(2026, 11, 18, 9));
    expect(dayOf.blocks[2].parts[0].minutes).toBe(90);
    expect(dayOf.missing[0]).toMatchObject({ late: true, minutes: 0 });
  });
  it("produces contiguous percentage ranges for a split without duplicating the task", () => {
    const work = create("Long", 300, "today");
    const result = arrange([work]);
    expect(result.blocks[0].parts[0]).toMatchObject({
      index: 1,
      count: 2,
      minutes: 180,
      from: 0,
      to: 60,
      task: { id: work.task.id },
    });
    expect(result.blocks[1].parts[0]).toMatchObject({
      index: 2,
      count: 2,
      minutes: 120,
      from: 60,
      to: 100,
      task: { id: work.task.id },
    });
    work.plan.progress_percent = 60;
    work.plan.completed_parts = 1;
    work.plan.remaining_minutes = 120;
    expect(
      arrange([work], [], new Date(2026, 11, 17, 13)).blocks[1].parts[0],
    ).toMatchObject({ index: 2, from: 60, to: 100 });
  });
  it("leaves waiting and inactive items out and keeps all project tasks outside planning", () => {
    const wait = create("Wait", 15);
    const idea = create("Idea", 20, "inactive");
    const external = create("Project", 10);
    wait.plan.paused = true;
    external.task.task_kind = "project";
    const { waiting, inactive, blocks } = arrange([wait, idea, external]);
    expect(waiting).toHaveLength(1);
    expect(inactive).toHaveLength(1);
    expect(blocks.flatMap((block) => block.parts)).toEqual([]);
  });
  it("suggests Monday work for the weekend without changing its deadline or recommending overtime", () => {
    const work = create("Monday", 420, "three_days", thursday);
    const saturday = new Date(2026, 11, 19, 9);
    const due = work.plan.due_at;
    const plan = arrange([work], [weekly], saturday);
    expect(plan.weekend).toBe(true);
    expect(plan.blocks[0].parts[0]).toMatchObject({ minutes: 180 });
    expect(plan.blocks[1].parts[0]).toMatchObject({ minutes: 240 });
    expect(plan.blocks[2].parts).toHaveLength(0);
    expect(work.plan.due_at).toBe(due);
  });
  it("keeps active work in the current block unless a genuine interruption needs the time", () => {
    const now = new Date(2026, 11, 17, 10);
    const running = create("Already started", 30);
    running.plan.started_at = new Date(2026, 11, 17, 9, 45).toISOString();
    const ordinary = create("Due later today", 60, "today");
    expect(
      arrange([ordinary, running], [], now, { am: 30 }).blocks[0].parts[0].task
        .title,
    ).toBe("Already started");
    const urgent = create("Urgent disruption", 30, "immediate");
    expect(
      arrange([ordinary, running, urgent], [], now, { am: 30 }).blocks[0]
        .parts[0].task.title,
    ).toBe("Urgent disruption");
  });
});
