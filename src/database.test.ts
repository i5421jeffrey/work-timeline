import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newTask } from "./time";
import type { Task } from "./types";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const projectId = "33333333-3333-4333-8333-333333333333";
const personId = "44444444-4444-4444-8444-444444444444";
const task: Task = {
  ...newTask(),
  title: "資料隔離測試",
  project_id: projectId,
  assignee_id: personId,
};
let db: PGlite;
let migratedLegacy: Record<string, unknown>;
const familyRoot: Task = {
  ...newTask(),
  title: "Parent",
  project_id: projectId,
};
const childA: Task = {
  ...newTask(),
  title: "Child A",
  parent_id: familyRoot.id,
  project_id: projectId,
  status: "completed",
};
const childB: Task = {
  ...newTask(),
  title: "Child B",
  parent_id: familyRoot.id,
  project_id: projectId,
};
const targetProject = "77777777-7777-4777-8777-777777777777";
async function asUser(id: string) {
  await db.exec(
    `reset role; set role authenticated; set request.jwt.claim.sub = '${id}';`,
  );
}
async function save(value = task, note = "") {
  return db.query("select public.save_task($1::jsonb, $2::text)", [
    JSON.stringify(value),
    note,
  ]);
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users(id) values ('${A}'), ('${B}');
  `);
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612100001_initial.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.query(
    "insert into public.projects(name,owner_id) values ('Legacy project',$1)",
    [A],
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612100002_project_dr.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.query(
    "insert into public.tasks(id,owner_id,title,planned_start,planned_end,progress,notes,actual_start,estimated_hours) values ('66666666-6666-4666-8666-666666666666',$1,'Legacy work','2026-01-01','2026-01-02',42,'keep legacy notes','2025-12-31',3)",
    [A],
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612100003_subtasks_owners.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  migratedLegacy = (
    await db.query(
      "select progress,legacy_progress,notes,estimated_hours,actual_start is not null as actual_preserved from public.tasks where id='66666666-6666-4666-8666-666666666666'",
    )
  ).rows[0] as Record<string, unknown>;
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612140001_task_health.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  expect(
    (await db.query("select health_status from public.tasks")).rows[0],
  ).toEqual({ health_status: null });
  const migrationRoot = "88888888-8888-4888-8888-888888888888";
  const migrationChild = "99999999-9999-4999-8999-999999999999";
  await db.query(
    "insert into public.tasks(id,owner_id,title,planned_start,planned_end,status,health_status,notes) values ($1,$2,'Migration parent','2026-01-01','2026-01-02','waiting','blocked','keep private notes')",
    [migrationRoot, A],
  );
  await db.query(
    "insert into public.tasks(id,owner_id,parent_id,title,planned_start,planned_end,status) values ($1,$2,$3,'Migration child','2026-01-01','2026-01-02','in_progress')",
    [migrationChild, A, migrationRoot],
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612140002_unified_task_state.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  expect(
    (
      await db.query(
        "select status,health_status,notes,legacy_task_state from public.tasks where id=$1",
        [migrationRoot],
      )
    ).rows[0],
  ).toEqual({
    status: "in_progress",
    health_status: null,
    notes: "keep private notes",
    legacy_task_state: {
      status: "waiting",
      health_status: "blocked",
      progress: 0,
    },
  });
  expect(
    (
      await db.query("select health_status from public.tasks where id=$1", [
        migrationChild,
      ])
    ).rows[0],
  ).toEqual({ health_status: null });
  await db.query("delete from public.tasks where id=$1", [migrationRoot]);
  const legacyCompleted = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  await db.query(
    "insert into public.tasks(id,owner_id,title,planned_start,planned_end,status,actual_end) values($1,$2,'Legacy completed','2026-12-13','2026-12-14','completed','2026-12-14T09:00:00Z')",
    [legacyCompleted, A],
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612150001_daily_tasks.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  expect(
    (
      await db.query(
        "select completed_at=actual_end as preserved from public.tasks where id=$1",
        [legacyCompleted],
      )
    ).rows[0],
  ).toEqual({ preserved: true });
  await db.query("delete from public.tasks where id=$1", [legacyCompleted]);
  expect(
    (
      await db.query(
        "select task_kind,daily_urgency,show_on_timeline,assigned_by,completed_at from public.tasks where id='66666666-6666-4666-8666-666666666666'",
      )
    ).rows[0],
  ).toEqual({
    task_kind: "project",
    daily_urgency: null,
    show_on_timeline: true,
    assigned_by: "",
    completed_at: null,
  });
  await db.query(
    "delete from public.tasks where id='66666666-6666-4666-8666-666666666666'",
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/202612150002_daily_planner.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30_000);
afterAll(async () => {
  await db?.close();
});

describe.sequential(
  "real PostgreSQL migration and RLS (PGlite with mocked auth.uid)",
  () => {
    it("preserves old fields and backs up manual progress while enabling automatic progress", () => {
      expect(migratedLegacy).toEqual({
        progress: 0,
        legacy_progress: 42,
        notes: "keep legacy notes",
        estimated_hours: "3",
        actual_preserved: true,
      });
    });
    it("creates project, person and task with atomic progress note", async () => {
      await asUser(A);
      await db.query("insert into public.projects(id,name) values ($1,'RCM')", [
        projectId,
      ]);
      await db.query(
        "insert into public.assignees(id,name,kind) values ($1,'自己','self')",
        [personId],
      );
      await save(task, "第一筆追蹤紀錄");
      const result = await db.query<{ title: string; owner_id: string }>(
        "select title, owner_id from public.tasks",
      );
      expect(result.rows).toEqual([{ title: task.title, owner_id: A }]);
      const notes = await db.query<{ body: string }>(
        "select body from public.task_updates",
      );
      expect(notes.rows.map((r) => r.body)).toEqual([
        "建立工作",
        "第一筆追蹤紀錄",
      ]);
    });
    it("keeps legacy projects unclassified and validates DR status pairs", async () => {
      const legacy = await db.query<{
        dr_stage: number | null;
        dr_status: number | null;
      }>(
        "select dr_stage,dr_status from public.projects where name='Legacy project'",
      );
      expect(legacy.rows[0]).toEqual({ dr_stage: null, dr_status: null });
      await expect(
        db.query("update public.projects set dr_stage=4 where id=$1", [
          projectId,
        ]),
      ).rejects.toThrow();
      await expect(
        db.query(
          "update public.projects set dr_stage=8,dr_status=2 where id=$1",
          [projectId],
        ),
      ).rejects.toThrow();
      await db.query(
        "update public.projects set dr_stage=4,dr_status=2,owner_assignee_id=$2 where id=$1",
        [projectId, personId],
      );
      await db.query("update public.projects set dr_status=4 where id=$1", [
        projectId,
      ]);
      expect(
        (
          await db.query<{ dr_stage: number }>(
            "select dr_stage from public.projects where id=$1",
            [projectId],
          )
        ).rows[0].dr_stage,
      ).toBe(4);
      await expect(
        db.query("update public.projects set dr_stage=3 where id=$1", [
          projectId,
        ]),
      ).rejects.toThrow(/backwards/);
      await expect(
        db.query("update public.projects set dr_stage=5 where id=$1", [
          projectId,
        ]),
      ).rejects.toThrow(/Gate/);
      await db.query(
        "update public.projects set dr_stage=5,gate_approved_at=now() where id=$1",
        [projectId],
      );
    });
    it("keeps planner writes atomic and planner data private without changing Gantt data", async () => {
      await asUser(A);
      const daily = {
        ...newTask(),
        title: "Private planner task",
        task_kind: "daily",
        daily_urgency: "today",
        show_on_timeline: false,
      };
      const meta = {
        dispatcher_id: personId,
        deadline_choice: "today",
        estimate_minutes: 60,
        remaining_minutes: 45,
        progress_percent: 25,
        completed_parts: 1,
        completed_segments: [
          { at: "2026-12-15T10:00:00Z", minutes: 15, percent: 25 },
        ],
        paused: false,
        note: "Private meeting prep",
      };
      const write = (value: object, data: object, updateTask = true) =>
        db.query("select public.save_daily_plan($1::jsonb,$2::jsonb,$3)", [
          JSON.stringify(value),
          JSON.stringify(data),
          updateTask,
        ]);
      await expect(
        write(daily, { ...meta, remaining_minutes: 90 }),
      ).rejects.toThrow();
      expect(
        (await db.query("select id from public.tasks where id=$1", [daily.id]))
          .rows,
      ).toHaveLength(0);
      await write(daily, meta);
      const event = crypto.randomUUID();
      await db.query(
        "insert into public.fixed_events(id,title,date,start_minute,end_minute,weekdays) values ($1,'Private meeting','2026-12-17',900,960,array[4])",
        [event],
      );
      await expect(
        db.query("update public.fixed_events set end_minute=800 where id=$1", [
          event,
        ]),
      ).rejects.toThrow();
      await expect(
        db.query(
          "insert into public.daily_plans(id,deadline_choice) values ($1,'today')",
          [task.id],
        ),
      ).rejects.toThrow();
      await asUser(B);
      expect(
        (
          await db.query("select id from public.fixed_events where id=$1", [
            event,
          ])
        ).rows,
      ).toHaveLength(0);
      expect(
        (
          await db.query("select id from public.daily_plans where id=$1", [
            daily.id,
          ])
        ).rows,
      ).toHaveLength(0);
      await expect(write(daily, meta, false)).rejects.toThrow(/accessible/);
      await expect(
        db.query(
          "insert into public.fixed_events(id,owner_id,title,date,start_minute,end_minute) values ($1,$2,'Foreign','2026-12-17',900,960)",
          [crypto.randomUUID(), A],
        ),
      ).rejects.toThrow();
      await expect(
        write({ ...daily, id: crypto.randomUUID() }, meta),
      ).rejects.toThrow();
      await asUser(A);
      await write(
        { ...daily, title: "Should not change" },
        { ...meta, note: "Updated private note" },
        false,
      );
      expect(
        (
          await db.query(
            "select title, notes, project_id from public.tasks where id=$1",
            [daily.id],
          )
        ).rows,
      ).toEqual([{ title: daily.title, notes: "", project_id: null }]);
      expect(
        (
          await db.query(
            "select note, progress_percent, dispatcher_id from public.daily_plans where id=$1",
            [daily.id],
          )
        ).rows,
      ).toEqual([
        {
          note: "Updated private note",
          progress_percent: 25,
          dispatcher_id: personId,
        },
      ]);
      await db.query("delete from public.tasks where id=$1", [daily.id]);
      expect(
        (
          await db.query("select id from public.daily_plans where id=$1", [
            daily.id,
          ])
        ).rows,
      ).toHaveLength(0);
      await db.query("delete from public.fixed_events where id=$1", [event]);
    });
    it("updates entities, records changes and normalizes completion", async () => {
      await db.query(
        "update public.projects set name='RCM updated' where id=$1",
        [projectId],
      );
      await db.query("update public.assignees set name='本人' where id=$1", [
        personId,
      ]);
      await save({ ...task, status: "completed", progress: 20 });
      const result = await db.query<{ progress: number; actual_end: string }>(
        "select progress, actual_end from public.tasks",
      );
      expect(result.rows[0].progress).toBe(100);
      expect(result.rows[0].actual_end).toBeTruthy();
      expect(
        (await db.query("select * from public.task_updates")).rows,
      ).toHaveLength(3);
    });
    it("persists independent task health, preserves it for old clients, and validates allowed values", async () => {
      await save({
        ...task,
        status: "completed",
        health_status: "solution_pending",
      });
      const saved = (
        await db.query(
          "select health_status,status,progress from public.tasks where id=$1",
          [task.id],
        )
      ).rows[0];
      expect(saved).toEqual({
        health_status: "solution_pending",
        status: "completed",
        progress: 100,
      });
      expect(
        (
          await db.query(
            "select dr_stage,dr_status from public.projects where id=$1",
            [projectId],
          )
        ).rows[0],
      ).toEqual({ dr_stage: 5, dr_status: 4 });
      const { health_status: _health, ...legacy } = {
        ...task,
        status: "completed",
      };
      await db.query("select public.save_task($1::jsonb)", [
        JSON.stringify(legacy),
      ]);
      expect(
        (
          await db.query("select health_status from public.tasks where id=$1", [
            task.id,
          ])
        ).rows[0],
      ).toEqual({ health_status: "solution_pending" });
      await expect(
        db.query(
          "update public.tasks set health_status='invalid' where id=$1",
          [task.id],
        ),
      ).rejects.toThrow();
      await save({ ...task, health_status: null });
      expect(
        (
          await db.query("select health_status from public.tasks where id=$1", [
            task.id,
          ])
        ).rows[0],
      ).toEqual({ health_status: null });
    });
    it("hides all private data from another account and denies overwrites", async () => {
      await asUser(B);
      for (const table of ["projects", "assignees", "tasks", "task_updates"]) {
        expect(
          (await db.query(`select * from public.${table}`)).rows,
        ).toHaveLength(0);
      }
      await expect(
        save({ ...task, health_status: "blocked" }),
      ).rejects.toThrow();
      await expect(
        db.query(
          "insert into public.projects(name,owner_id) values ('intrusion',$1)",
          [A],
        ),
      ).rejects.toThrow();
    });
    it("rejects cross-owner project and person references, including via RPC", async () => {
      await expect(
        db.query(
          "insert into public.projects(name,owner_assignee_id) values ('cross-owner',$1)",
          [personId],
        ),
      ).rejects.toThrow(/foreign key/i);
      await expect(save({ ...task, id: crypto.randomUUID() })).rejects.toThrow(
        /foreign key/i,
      );
      await expect(
        save({ ...task, id: crypto.randomUUID(), project_id: null }),
      ).rejects.toThrow(/foreign key/i);
    });
    it("blocks anonymous reads and RPC execution", async () => {
      await db.exec(
        "reset role; set role anon; set request.jwt.claim.sub = '';",
      );
      await expect(db.query("select * from public.tasks")).rejects.toThrow(
        /permission denied/i,
      );
      await expect(save()).rejects.toThrow(/permission denied/i);
    });
    it("rejects inverted dates transactionally, then cascade-deletes task history", async () => {
      await asUser(A);
      const before = (await db.query("select * from public.task_updates")).rows
        .length;
      await expect(
        save({ ...task, planned_end: "2000-01-01T00:00:00Z" }, "must not save"),
      ).rejects.toThrow();
      expect(
        (await db.query("select * from public.task_updates")).rows,
      ).toHaveLength(before);
      await db.query("delete from public.tasks where id=$1", [task.id]);
      expect(
        (await db.query("select * from public.task_updates")).rows,
      ).toHaveLength(0);
    });
    it("computes parent progress, prevents manual overrides and automatically completes/reopens", async () => {
      await asUser(A);
      await save(familyRoot);
      await save(childA);
      await save(childB);
      const root = async () =>
        (
          await db.query<{ progress: number; status: string }>(
            "select progress,status from public.tasks where id=$1",
            [familyRoot.id],
          )
        ).rows[0];
      expect(await root()).toEqual({ progress: 50, status: "in_progress" });
      await db.query("update public.tasks set progress=97 where id=$1", [
        familyRoot.id,
      ]);
      expect((await root()).progress).toBe(50);
      await save({
        ...familyRoot,
        status: "completed",
        health_status: "on_track",
      });
      expect(await root()).toEqual({ progress: 50, status: "in_progress" });
      await save({ ...childB, status: "completed" });
      expect(await root()).toEqual({ progress: 100, status: "completed" });
      await save({ ...familyRoot, status: "completed" });
      await save({ ...childB, status: "in_progress" });
      expect(await root()).toEqual({ progress: 50, status: "in_progress" });
    });
    it("derives the worst unfinished child, ignores completed children and updates on health-only edits and deletion", async () => {
      const state = async () =>
        (
          await db.query(
            "select health_status,status,progress from public.tasks where id=$1",
            [familyRoot.id],
          )
        ).rows[0];
      await save({
        ...childA,
        status: "in_progress",
        health_status: "on_track",
      });
      for (const [health, status] of [
        ["on_track", "in_progress"],
        ["in_progress", "in_progress"],
        ["solution_pending", "waiting"],
        ["blocked", "blocked"],
      ] as const) {
        await save({ ...childB, status: "in_progress", health_status: health });
        expect(await state()).toEqual({
          health_status: health,
          status,
          progress: 0,
        });
      }
      await save({
        ...familyRoot,
        status: "completed",
        health_status: "on_track",
      });
      expect(await state()).toEqual({
        health_status: "blocked",
        status: "blocked",
        progress: 0,
      });
      await save({ ...childB, status: "completed", health_status: "blocked" });
      expect(await state()).toEqual({
        health_status: "on_track",
        status: "in_progress",
        progress: 50,
      });
      await save({ ...childA, status: "completed", health_status: "on_track" });
      expect(await state()).toEqual({
        health_status: null,
        status: "completed",
        progress: 100,
      });
      await save({
        ...childB,
        status: "not_started",
        health_status: "blocked",
      });
      expect(await state()).toEqual({
        health_status: "blocked",
        status: "blocked",
        progress: 50,
      });
      await db.query(
        "update public.tasks set health_status='solution_pending' where id=$1",
        [childB.id],
      );
      expect(await state()).toEqual({
        health_status: "solution_pending",
        status: "waiting",
        progress: 50,
      });
      await db.query("delete from public.tasks where id=$1", [childB.id]);
      expect(await state()).toEqual({
        health_status: null,
        status: "completed",
        progress: 100,
      });
      await save(childB);
      expect(await state()).toEqual({
        health_status: null,
        status: "in_progress",
        progress: 50,
      });
      await save({ ...childB, health_status: "blocked" });
      expect(await state()).toEqual({
        health_status: "blocked",
        status: "blocked",
        progress: 50,
      });
      await save({ ...childA, status: "in_progress", health_status: null });
      expect(await state()).toEqual({
        health_status: "blocked",
        status: "blocked",
        progress: 0,
      });
      await save({ ...childB, health_status: "on_track" });
      expect(await state()).toEqual({
        health_status: null,
        status: "in_progress",
        progress: 0,
      });
      await save(childA);
      await save(childB);
    });
    it("atomically moves all family members, guards stale undo and rejects standalone child moves", async () => {
      await db.query(
        "insert into public.projects(id,name) values ($1,'Target')",
        [targetProject],
      );
      const before = (
        await db.query(
          "select id,planned_start,planned_end,assignee_id,status,progress from public.tasks where id=$1 or parent_id=$1 order by id",
          [familyRoot.id],
        )
      ).rows;
      await db.query("select public.move_task_project($1,$2,$3)", [
        familyRoot.id,
        targetProject,
        projectId,
      ]);
      const after = (
        await db.query(
          "select id,planned_start,planned_end,assignee_id,status,progress from public.tasks where id=$1 or parent_id=$1 order by id",
          [familyRoot.id],
        )
      ).rows;
      expect(after).toEqual(before);
      expect(
        (
          await db.query(
            "select distinct project_id from public.tasks where id=$1 or parent_id=$1",
            [familyRoot.id],
          )
        ).rows,
      ).toEqual([{ project_id: targetProject }]);
      await expect(
        db.query("select public.move_task_project($1,$2,$3)", [
          familyRoot.id,
          null,
          projectId,
        ]),
      ).rejects.toThrow(/changed/);
      await expect(
        db.query("select public.move_task_project($1,$2,$3)", [
          childA.id,
          null,
          targetProject,
        ]),
      ).rejects.toThrow(/parent/);
      await db.query("select public.move_task_project($1,$2,$3)", [
        familyRoot.id,
        projectId,
        targetProject,
      ]);
      await expect(
        db.query("update public.tasks set project_id=$2 where id=$1", [
          childA.id,
          targetProject,
        ]),
      ).rejects.toThrow(/same project/);
    });
    it("prevents nesting, cycles, cross-account parents and unauthorized moves", async () => {
      await expect(
        save({
          ...newTask(),
          title: "grandchild",
          parent_id: childA.id,
          project_id: projectId,
        }),
      ).rejects.toThrow(/parent/);
      await expect(
        db.query("update public.tasks set parent_id=id where id=$1", [
          familyRoot.id,
        ]),
      ).rejects.toThrow(/Reparenting/);
      await asUser(B);
      await expect(
        save({
          ...newTask(),
          title: "foreign child",
          parent_id: familyRoot.id,
          project_id: projectId,
        }),
      ).rejects.toThrow(/parent/);
      await expect(
        db.query("select public.move_task_project($1,$2,$3)", [
          familyRoot.id,
          null,
          projectId,
        ]),
      ).rejects.toThrow(/accessible/);
      await asUser(A);
    });
    it("validates avatar presets and cascade-deletes family history", async () => {
      await db.query(
        "update public.assignees set avatar='cat',avatar_color='#24675b' where id=$1",
        [personId],
      );
      await expect(
        db.query(
          "update public.assignees set avatar='not-an-icon' where id=$1",
          [personId],
        ),
      ).rejects.toThrow();
      await expect(
        db.query(
          "update public.assignees set avatar_color='javascript:bad' where id=$1",
          [personId],
        ),
      ).rejects.toThrow();
      await db.query("delete from public.tasks where id=$1", [familyRoot.id]);
      expect(
        (
          await db.query(
            "select id from public.tasks where id=$1 or parent_id=$1",
            [familyRoot.id],
          )
        ).rows,
      ).toHaveLength(0);
      expect(
        (
          await db.query(
            "select id from public.task_updates where task_id in ($1,$2,$3)",
            [familyRoot.id, childA.id, childB.id],
          )
        ).rows,
      ).toHaveLength(0);
    });
    it("persists daily metadata, inherits it across a family and preserves it for legacy clients", async () => {
      await asUser(A);
      const daily = {
        ...newTask(),
        title: "Daily root",
        task_kind: "daily" as const,
        daily_urgency: "immediate" as const,
        show_on_timeline: false,
        assigned_by: "Supervisor",
      };
      const dailyChild = {
        ...newTask(),
        title: "Daily child",
        parent_id: daily.id,
        health_status: "blocked" as const,
      };
      await save(daily);
      await save(dailyChild);
      const fields = "task_kind,daily_urgency,show_on_timeline,assigned_by";
      const rows = (
        await db.query(
          `select ${fields} from public.tasks where id=$1 or parent_id=$1`,
          [daily.id],
        )
      ).rows;
      expect(rows).toHaveLength(2);
      for (const row of rows)
        expect(row).toEqual({
          task_kind: "daily",
          daily_urgency: "immediate",
          show_on_timeline: false,
          assigned_by: "Supervisor",
        });
      const updated = {
        ...daily,
        daily_urgency: "today" as const,
        show_on_timeline: true,
        assigned_by: "Team lead",
      };
      await save(updated);
      expect(
        (
          await db.query(`select ${fields} from public.tasks where id=$1`, [
            dailyChild.id,
          ])
        ).rows[0],
      ).toEqual({
        task_kind: "daily",
        daily_urgency: "today",
        show_on_timeline: true,
        assigned_by: "Team lead",
      });
      const legacy = { ...daily } as Record<string, unknown>;
      for (const key of [
        "task_kind",
        "daily_urgency",
        "show_on_timeline",
        "assigned_by",
      ])
        delete legacy[key];
      legacy.title = "Legacy rename";
      await db.query("select public.save_task($1::jsonb)", [
        JSON.stringify(legacy),
      ]);
      expect(
        (
          await db.query(`select ${fields} from public.tasks where id=$1`, [
            daily.id,
          ])
        ).rows[0],
      ).toEqual({
        task_kind: "daily",
        daily_urgency: "today",
        show_on_timeline: true,
        assigned_by: "Team lead",
      });
      const wrongKind = {
        ...updated,
        task_kind: "project" as const,
        daily_urgency: null,
      };
      await expect(save(wrongKind)).rejects.toThrow(/kind/);
      const wrongUrgency = { ...updated, daily_urgency: "later" };
      await expect(save(wrongUrgency as typeof updated)).rejects.toThrow();
      const longAssigner = { ...updated, assigned_by: "x".repeat(121) };
      await expect(save(longAssigner)).rejects.toThrow();
      await asUser(B);
      expect(
        (
          await db.query(
            `select ${fields} from public.tasks where id=$1 or parent_id=$1`,
            [daily.id],
          )
        ).rows,
      ).toHaveLength(0);
      await expect(save(updated)).rejects.toThrow();
      const foreign = { ...dailyChild, id: crypto.randomUUID() };
      await expect(save(foreign)).rejects.toThrow(/parent/i);
      await asUser(A);
      await save({ ...dailyChild, status: "completed" });
      const first = (
        await db.query(
          "select status,completed_at,actual_end from public.tasks where id=$1",
          [daily.id],
        )
      ).rows[0] as Record<string, unknown>;
      expect(first.status).toBe("completed");
      expect(first.completed_at).toBeTruthy();
      await save({
        ...dailyChild,
        status: "in_progress",
        health_status: "on_track",
      });
      const reopened = (
        await db.query(
          "select status,health_status,completed_at,actual_end from public.tasks where id=$1",
          [daily.id],
        )
      ).rows[0];
      expect(reopened).toMatchObject({
        status: "in_progress",
        health_status: "on_track",
        completed_at: null,
        actual_end: first.actual_end,
      });
      await save({ ...dailyChild, status: "completed" });
      const second = (
        await db.query(
          "select completed_at,actual_end from public.tasks where id=$1",
          [daily.id],
        )
      ).rows[0] as Record<string, unknown>;
      expect(
        new Date(String(second.completed_at)).getTime(),
      ).toBeGreaterThanOrEqual(new Date(String(first.completed_at)).getTime());
      expect(second.actual_end).toEqual(first.actual_end);
      await db.query(
        "update public.tasks set completed_at='2000-01-01' where id=$1",
        [daily.id],
      );
      expect(
        (
          await db.query("select completed_at from public.tasks where id=$1", [
            daily.id,
          ])
        ).rows[0],
      ).toEqual({ completed_at: second.completed_at });
      await db.query("delete from public.tasks where id=$1", [daily.id]);
      expect(
        (
          await db.query(
            "select id from public.tasks where id=$1 or parent_id=$1",
            [daily.id],
          )
        ).rows,
      ).toHaveLength(0);
    });
  },
);
