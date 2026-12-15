-- Sixth migration: daily capture shares the same private task records and states.
-- Apply after the first five migrations and before publishing the daily-task UI.
begin;

alter table public.tasks
  add column task_kind text not null default 'project' check (task_kind in ('project','daily')),
  add column daily_urgency text check (daily_urgency in ('immediate','today')),
  add column show_on_timeline boolean not null default true,
  add column assigned_by text not null default '' check (char_length(assigned_by)<=120),
  add column completed_at timestamptz;
alter table public.tasks add constraint tasks_daily_kind_urgency check (
  (task_kind='daily' and daily_urgency is not null) or
  (task_kind='project' and daily_urgency is null)
);
alter table public.tasks add constraint tasks_project_timeline check (
  task_kind='daily' or show_on_timeline
);

-- Only use an actual historical completion timestamp, never guess from update time.
update public.tasks set completed_at=actual_end where status='completed';
set constraints all immediate;

create function public.guard_daily_metadata() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare parent_row public.tasks;
begin
  if new.parent_id is not null then
    select * into parent_row from public.tasks where id=new.parent_id and owner_id=new.owner_id for update;
    if not found then raise exception 'Parent task not accessible'; end if;
    new.task_kind:=parent_row.task_kind;
    new.daily_urgency:=parent_row.daily_urgency;
    new.show_on_timeline:=parent_row.show_on_timeline;
    new.assigned_by:=parent_row.assigned_by;
  end if;
  if tg_op='UPDATE' and new.task_kind is distinct from old.task_kind then
    raise exception 'Task kind cannot change; use timeline visibility or project assignment';
  end if;
  return new;
end;
$$;
create trigger tasks_kind_guard before insert or update on public.tasks
  for each row execute function public.guard_daily_metadata();

-- Runs after tasks_stamp, so automatic parent completion has already been derived.
-- Keep actual_end as legacy history; completed_at tracks the latest completion cycle.
create function public.stamp_daily_completion() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status='completed' then
    if tg_op='INSERT' then new.completed_at:=now();
    elsif old.status<>'completed' then new.completed_at:=now();
    else new.completed_at:=old.completed_at;
    end if;
  else new.completed_at:=null;
  end if;
  return new;
end;
$$;
create trigger tasks_z_daily_completion before insert or update on public.tasks
  for each row execute function public.stamp_daily_completion();

create function public.sync_daily_family() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.parent_id is null then
    update public.tasks set daily_urgency=new.daily_urgency,
      show_on_timeline=new.show_on_timeline,assigned_by=new.assigned_by
    where parent_id=new.id and owner_id=new.owner_id;
  end if;
  return null;
end;
$$;
create trigger tasks_daily_family after update of daily_urgency,show_on_timeline,assigned_by on public.tasks
  for each row execute function public.sync_daily_family();

create or replace function public.save_task(task_data jsonb, update_body text default '') returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  task_uuid uuid := (task_data->>'id')::uuid;
  parent_uuid uuid := nullif(task_data->>'parent_id','')::uuid;
  old_task public.tasks;
  parent_task public.tasks;
  project_uuid uuid;
  health_value text;
  kind_value text;
  urgency_value text;
  timeline_value boolean;
  assigner_value text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into old_task from public.tasks where id=task_uuid;
  if found and old_task.parent_id is distinct from parent_uuid then raise exception 'Reparenting is not supported'; end if;
  health_value:=case when task_data ? 'health_status' then task_data->>'health_status' else old_task.health_status end;
  kind_value:=coalesce(task_data->>'task_kind',old_task.task_kind,'project');
  urgency_value:=case when task_data ? 'daily_urgency' then task_data->>'daily_urgency'
    else coalesce(old_task.daily_urgency,case when kind_value='daily' then 'today' else null end) end;
  timeline_value:=coalesce((task_data->>'show_on_timeline')::boolean,old_task.show_on_timeline,kind_value<>'daily');
  assigner_value:=coalesce(task_data->>'assigned_by',old_task.assigned_by,'');
  if parent_uuid is not null then
    select * into parent_task from public.tasks where id=parent_uuid for update;
    if not found or parent_task.parent_id is not null then raise exception 'Invalid parent task'; end if;
    project_uuid:=parent_task.project_id;
  elsif old_task.id is not null then project_uuid:=old_task.project_id;
  else project_uuid:=nullif(task_data->>'project_id','')::uuid;
  end if;
  insert into public.tasks as persisted (
    id,parent_id,title,description,project_id,assignee_id,planned_start,planned_end,priority,status,health_status,
    task_kind,daily_urgency,show_on_timeline,assigned_by
  ) values (
    task_uuid,parent_uuid,task_data->>'title',coalesce(task_data->>'description',''),
    project_uuid,nullif(task_data->>'assignee_id','')::uuid,
    (task_data->>'planned_start')::timestamptz,(task_data->>'planned_end')::timestamptz,
    task_data->>'priority',task_data->>'status',health_value,kind_value,urgency_value,timeline_value,assigner_value
  ) on conflict (id) do update set
    title=excluded.title,description=excluded.description,assignee_id=excluded.assignee_id,
    planned_start=excluded.planned_start,planned_end=excluded.planned_end,
    priority=excluded.priority,status=excluded.status,
    health_status=case when task_data ? 'health_status' then excluded.health_status else persisted.health_status end,
    task_kind=case when task_data ? 'task_kind' then excluded.task_kind else persisted.task_kind end,
    daily_urgency=case when task_data ? 'daily_urgency' then excluded.daily_urgency else persisted.daily_urgency end,
    show_on_timeline=case when task_data ? 'show_on_timeline' then excluded.show_on_timeline else persisted.show_on_timeline end,
    assigned_by=case when task_data ? 'assigned_by' then excluded.assigned_by else persisted.assigned_by end;
  if length(trim(coalesce(update_body,'')))>0 then
    insert into public.task_updates(task_id,body) values(task_uuid,trim(update_body));
  end if;
  return task_uuid;
end;
$$;
revoke all on function public.guard_daily_metadata(),public.stamp_daily_completion(),public.sync_daily_family() from public,anon;
revoke all on function public.save_task(jsonb,text) from public,anon;
grant execute on function public.save_task(jsonb,text) to authenticated;
commit;
