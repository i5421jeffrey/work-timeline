-- Run once in a new Supabase project's SQL Editor, or use supabase db push.
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  color text not null default '#8b85f5' check (color ~ '^#[0-9a-fA-F]{6}$'),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.assignees (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'colleague' check (kind in ('self', 'colleague', 'vendor')),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  project_id uuid,
  assignee_id uuid,
  planned_start timestamptz not null,
  planned_end timestamptz not null,
  actual_start timestamptz,
  actual_end timestamptz,
  estimated_hours numeric not null default 0 check (estimated_hours >= 0 and estimated_hours <> 'NaN'::numeric),
  priority text not null default 'medium' check (priority in ('urgent', 'high', 'medium', 'low')),
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'waiting', 'blocked', 'completed')),
  progress integer not null default 0 check (progress between 0 and 100),
  latest_update text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (planned_end >= planned_start),
  check (actual_end is null or actual_start is null or actual_end >= actual_start),
  check (status <> 'completed' or (progress = 100 and actual_end is not null)),
  unique (id, owner_id),
  foreign key (project_id, owner_id) references public.projects(id, owner_id),
  foreign key (assignee_id, owner_id) references public.assignees(id, owner_id)
);

create table public.task_updates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid not null,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now(),
  foreign key (task_id, owner_id) references public.tasks(id, owner_id) on delete cascade
);

create index tasks_owner_start on public.tasks(owner_id, planned_start);
create index tasks_owner_end on public.tasks(owner_id, planned_end);
create index task_updates_owner_task on public.task_updates(owner_id, task_id, created_at desc);
create index projects_owner on public.projects(owner_id);
create index assignees_owner on public.assignees(owner_id);

alter table public.projects enable row level security;
alter table public.assignees enable row level security;
alter table public.tasks enable row level security;
alter table public.task_updates enable row level security;

create policy own_projects on public.projects for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_assignees on public.assignees for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_tasks on public.tasks for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_task_updates on public.task_updates for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Explicit grants: don't rely on project-wide default privileges.
revoke all on public.projects, public.assignees, public.tasks, public.task_updates from anon;
grant select, insert, update, delete on public.projects, public.assignees, public.tasks, public.task_updates to authenticated;

create function public.stamp_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_table_name = 'tasks' then
    if new.status = 'completed' then
      new.progress := 100;
      new.actual_end := coalesce(new.actual_end, now());
    end if;
  end if;
  return new;
end;
$$;
create trigger projects_stamp before update on public.projects for each row execute function public.stamp_update();
create trigger assignees_stamp before update on public.assignees for each row execute function public.stamp_update();
create trigger tasks_stamp before insert or update on public.tasks for each row execute function public.stamp_update();

-- An immutable-by-convention audit entry for each task change, including direct API writes.
-- Security INVOKER: all writes continue to be checked by RLS.
create function public.record_task_change() returns trigger
language plpgsql set search_path = '' as $$
declare changes jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.task_updates(task_id, owner_id, body) values (new.id, new.owner_id, '建立工作');
  else
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
      into changes
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o on o.key = n.key
      where n.value is distinct from o.value and n.key not in ('updated_at', 'owner_id');
    if changes <> '{}'::jsonb then
      insert into public.task_updates(task_id, owner_id, body)
        values (new.id, new.owner_id, '工作異動 ' || changes::text);
    end if;
  end if;
  return new;
end;
$$;
create trigger tasks_audit after insert or update on public.tasks for each row execute function public.record_task_change();

-- Atomic task + note save. Only the declared editable fields are accepted.
create function public.save_task(task_data jsonb, update_body text default '') returns uuid
language plpgsql security invoker set search_path = '' as $$
declare task_id uuid := (task_data->>'id')::uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  insert into public.tasks (
    id, title, description, project_id, assignee_id, planned_start, planned_end,
    actual_start, actual_end, estimated_hours, priority, status, progress, latest_update, notes
  ) values (
    task_id, task_data->>'title', coalesce(task_data->>'description', ''),
    nullif(task_data->>'project_id', '')::uuid, nullif(task_data->>'assignee_id', '')::uuid,
    (task_data->>'planned_start')::timestamptz, (task_data->>'planned_end')::timestamptz,
    nullif(task_data->>'actual_start', '')::timestamptz, nullif(task_data->>'actual_end', '')::timestamptz,
    coalesce((task_data->>'estimated_hours')::numeric, 0), task_data->>'priority',
    task_data->>'status', (task_data->>'progress')::integer,
    coalesce(task_data->>'latest_update', ''), coalesce(task_data->>'notes', '')
  ) on conflict (id) do update set
    title = excluded.title, description = excluded.description,
    project_id = excluded.project_id, assignee_id = excluded.assignee_id,
    planned_start = excluded.planned_start, planned_end = excluded.planned_end,
    actual_start = excluded.actual_start, actual_end = excluded.actual_end,
    estimated_hours = excluded.estimated_hours, priority = excluded.priority,
    status = excluded.status, progress = excluded.progress,
    latest_update = excluded.latest_update, notes = excluded.notes;
  if length(trim(coalesce(update_body, ''))) > 0 then
    insert into public.task_updates(task_id, body) values (task_id, trim(update_body));
  end if;
  return task_id;
end;
$$;
revoke all on function public.save_task(jsonb, text) from public, anon;
grant execute on function public.save_task(jsonb, text) to authenticated;
revoke all on function public.stamp_update(), public.record_task_change() from public, anon;
