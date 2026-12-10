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
}, 30_000);
afterAll(async () => {
  await db?.close();
});

describe.sequential(
  "real PostgreSQL migration and RLS (PGlite with mocked auth.uid)",
  () => {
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
    it("hides all private data from another account and denies overwrites", async () => {
      await asUser(B);
      for (const table of ["projects", "assignees", "tasks", "task_updates"]) {
        expect(
          (await db.query(`select * from public.${table}`)).rows,
        ).toHaveLength(0);
      }
      await expect(save()).rejects.toThrow();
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
  },
);
