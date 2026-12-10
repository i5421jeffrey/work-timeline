-- Two-level task trees, OWNER presets and server-enforced progress.
-- Removed form fields remain in storage. Preserve the former manual progress too.
alter table public.assignees
  add column avatar text not null default 'person' check (avatar in ('person','bot','cat','dog','bird','rabbit','fish')),
  add column avatar_color text not null default '#525252' check (avatar_color ~ '^#[0-9a-fA-F]{6}$');
alter table public.tasks
  add column parent_id uuid,
  add column legacy_progress integer;
update public.tasks set legacy_progress = progress;
alter table public.tasks add constraint task_parent_owner foreign key (parent_id,owner_id)
  references public.tasks(id,owner_id) on delete cascade;
create index tasks_owner_parent on public.tasks(owner_id,parent_id);

create function public.guard_task_tree() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare parent_row public.tasks;
begin
  if tg_op='UPDATE' and new.parent_id is distinct from old.parent_id then
    raise exception 'Reparenting is not supported';
  end if;
  if new.parent_id is not null then
    select * into parent_row from public.tasks where id=new.parent_id and owner_id=new.owner_id for update;
    if not found or parent_row.parent_id is not null or new.id=new.parent_id then
      raise exception 'A subtask must belong to an accessible root task';
    end if;
  end if;
  return new;
end;
$$;
create trigger tasks_hierarchy before insert or update on public.tasks
  for each row execute function public.guard_task_tree();

-- Deferred so a whole family can move projects in one atomic transaction.
create function public.check_task_family_project() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (
    select 1 from public.tasks child join public.tasks parent
      on child.parent_id=parent.id and child.owner_id=parent.owner_id
    where (child.id=new.id or parent.id=new.id)
      and child.project_id is distinct from parent.project_id
  ) then raise exception 'Subtasks and parent must belong to the same project'; end if;
  return null;
end;
$$;
create constraint trigger task_family_project after insert or update on public.tasks
  deferrable initially deferred for each row execute function public.check_task_family_project();

create or replace function public.stamp_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare child_count integer; child_progress integer;
begin
  new.updated_at := now();
  if tg_table_name='tasks' then
    select count(*), coalesce(round(avg(case when status='completed' then 100 else 0 end)),0)
      into child_count,child_progress from public.tasks where parent_id=new.id and owner_id=new.owner_id;
    if child_count > 0 then
      new.progress := child_progress;
      if new.status='completed' and child_progress<100 then
        if tg_op='UPDATE' and old.status='completed' then new.status := 'in_progress';
        else raise exception 'Complete all subtasks before closing the parent task'; end if;
      end if;
    else
      new.progress := case when new.status='completed' then 100 else 0 end;
    end if;
    if new.status='completed' then new.actual_end:=coalesce(new.actual_end,now()); end if;
  end if;
  return new;
end;
$$;
create function public.refresh_parent_progress() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare parent_uuid uuid;
begin
  if tg_op='DELETE' then parent_uuid:=old.parent_id; else parent_uuid:=new.parent_id; end if;
  if parent_uuid is not null then
    -- The BEFORE trigger recalculates the value, and the existing audit trigger records it.
    update public.tasks set progress=progress where id=parent_uuid;
  end if;
  return null;
end;
$$;
create trigger tasks_parent_progress after insert or delete or update of status on public.tasks
  for each row execute function public.refresh_parent_progress();
-- Normalize once; original manual values remain in legacy_progress.
update public.tasks set progress=progress;

create or replace function public.save_task(task_data jsonb, update_body text default '') returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  task_uuid uuid := (task_data->>'id')::uuid;
  parent_uuid uuid := nullif(task_data->>'parent_id','')::uuid;
  old_task public.tasks;
  parent_task public.tasks;
  project_uuid uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into old_task from public.tasks where id=task_uuid;
  if found and old_task.parent_id is distinct from parent_uuid then raise exception 'Reparenting is not supported'; end if;
  if parent_uuid is not null then
    select * into parent_task from public.tasks where id=parent_uuid for update;
    if not found or parent_task.parent_id is not null then raise exception 'Invalid parent task'; end if;
    project_uuid:=parent_task.project_id;
  elsif old_task.id is not null then project_uuid:=old_task.project_id;
  else project_uuid:=nullif(task_data->>'project_id','')::uuid;
  end if;
  insert into public.tasks(id,parent_id,title,description,project_id,assignee_id,planned_start,planned_end,priority,status)
  values (
    task_uuid,parent_uuid,task_data->>'title',coalesce(task_data->>'description',''),
    project_uuid,nullif(task_data->>'assignee_id','')::uuid,
    (task_data->>'planned_start')::timestamptz,(task_data->>'planned_end')::timestamptz,
    task_data->>'priority',task_data->>'status'
  ) on conflict (id) do update set
    title=excluded.title,description=excluded.description,assignee_id=excluded.assignee_id,
    planned_start=excluded.planned_start,planned_end=excluded.planned_end,
    priority=excluded.priority,status=excluded.status;
  if length(trim(coalesce(update_body,'')))>0 then
    insert into public.task_updates(task_id,body) values(task_uuid,trim(update_body));
  end if;
  return task_uuid;
end;
$$;

create function public.move_task_project(task_uuid uuid,target_project uuid,expected_project uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare root_task public.tasks;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into root_task from public.tasks where id=task_uuid for update;
  if not found then raise exception 'Task not accessible'; end if;
  if root_task.parent_id is not null then raise exception 'Move the parent task with all its subtasks'; end if;
  if root_task.project_id is distinct from expected_project then raise exception 'Project changed; reload before moving or undoing'; end if;
  if target_project is not null and not exists (
    select 1 from public.projects where id=target_project and not archived
  ) then raise exception 'Target project not accessible or archived'; end if;
  update public.tasks set project_id=target_project where id=task_uuid or parent_id=task_uuid;
end;
$$;
revoke all on function public.guard_task_tree(),public.check_task_family_project(),public.refresh_parent_progress() from public,anon;
revoke all on function public.move_task_project(uuid,uuid,uuid) from public,anon;
grant execute on function public.move_task_project(uuid,uuid,uuid) to authenticated;
