-- Independent, optional parent-task health. Never infer from task or project status.
alter table public.tasks add column health_status text;
alter table public.tasks add constraint tasks_health_status_check
  check (health_status is null or health_status in ('on_track','in_progress','solution_pending','blocked'));
alter table public.tasks add constraint tasks_parent_health_only
  check (parent_id is null or health_status is null);

-- Keep the existing security-invoker/RLS, legacy-field preservation and family rules.
create or replace function public.save_task(task_data jsonb, update_body text default '') returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  task_uuid uuid := (task_data->>'id')::uuid;
  parent_uuid uuid := nullif(task_data->>'parent_id','')::uuid;
  old_task public.tasks;
  parent_task public.tasks;
  project_uuid uuid;
  health_value text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into old_task from public.tasks where id=task_uuid;
  if found and old_task.parent_id is distinct from parent_uuid then raise exception 'Reparenting is not supported'; end if;
  health_value := case when task_data ? 'health_status' then task_data->>'health_status' else old_task.health_status end;
  if parent_uuid is not null then
    select * into parent_task from public.tasks where id=parent_uuid for update;
    if not found or parent_task.parent_id is not null then raise exception 'Invalid parent task'; end if;
    project_uuid:=parent_task.project_id;
  elsif old_task.id is not null then project_uuid:=old_task.project_id;
  else project_uuid:=nullif(task_data->>'project_id','')::uuid;
  end if;
  insert into public.tasks as persisted(id,parent_id,title,description,project_id,assignee_id,planned_start,planned_end,priority,status,health_status)
  values (
    task_uuid,parent_uuid,task_data->>'title',coalesce(task_data->>'description',''),
    project_uuid,nullif(task_data->>'assignee_id','')::uuid,
    (task_data->>'planned_start')::timestamptz,(task_data->>'planned_end')::timestamptz,
    task_data->>'priority',task_data->>'status',health_value
  ) on conflict (id) do update set
    title=excluded.title,description=excluded.description,assignee_id=excluded.assignee_id,
    planned_start=excluded.planned_start,planned_end=excluded.planned_end,
    priority=excluded.priority,status=excluded.status,
    health_status=case when task_data ? 'health_status' then excluded.health_status else persisted.health_status end;
  if length(trim(coalesce(update_body,'')))>0 then
    insert into public.task_updates(task_id,body) values(task_uuid,trim(update_body));
  end if;
  return task_uuid;
end;
$$;
revoke all on function public.save_task(jsonb,text) from public,anon;
grant execute on function public.save_task(jsonb,text) to authenticated;
