-- Fifth migration: one task state; parents derive the worst unfinished child.
-- Run after all four earlier migrations, before deploying the new task-state UI.
-- Legacy missing health stays unknown; no task/project-status inference.
begin;

-- Preserve the original states before normalizing any existing family.
alter table public.tasks add column legacy_task_state jsonb;
alter table public.tasks drop constraint tasks_parent_health_only;
update public.tasks set legacy_task_state=jsonb_build_object(
  'status',status,'health_status',health_status,'progress',progress
);
-- Flush deferred family checks before replacing table triggers.
set constraints all immediate;

-- Serialize child deletion with other edits to the same parent, just as
-- the existing hierarchy guard already does for child inserts/updates.
create or replace function public.guard_task_tree() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare parent_row public.tasks;
begin
  if tg_op='DELETE' then
    if old.parent_id is not null then
      perform 1 from public.tasks where id=old.parent_id and owner_id=old.owner_id for update;
    end if;
    return old;
  end if;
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
create trigger tasks_hierarchy_delete before delete on public.tasks
  for each row execute function public.guard_task_tree();

create or replace function public.stamp_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare child_count integer; completed_count integer; unknown_count integer; worst integer;
begin
  new.updated_at:=now();
  if tg_table_name='tasks' then
    select count(*),
      count(*) filter (where status='completed'),
      count(*) filter (where status<>'completed' and health_status is null),
      coalesce(max(case when status='completed' then 0 else
        case health_status when 'blocked' then 4 when 'solution_pending' then 3
          when 'in_progress' then 2 when 'on_track' then 1 else 0 end end),0)
    into child_count,completed_count,unknown_count,worst
    from public.tasks where parent_id=new.id and owner_id=new.owner_id;
    if child_count>0 then
      new.progress:=round(100.0*completed_count/child_count);
      if completed_count=child_count then
        new.status:='completed';
        new.health_status:=null;
      else
        new.health_status:=case
          when worst=4 then 'blocked'
          when unknown_count>0 then null
          when worst=3 then 'solution_pending'
          when worst=2 then 'in_progress'
          when worst=1 then 'on_track'
          else null end;
        new.status:=case new.health_status when 'blocked' then 'blocked'
          when 'solution_pending' then 'waiting' else 'in_progress' end;
      end if;
    else
      -- Old missing health stays missing; explicit leaf choices keep the
      -- lifecycle column consistent for older clients, without exposing it
      -- as a second independent control in the new UI.
      if new.status<>'completed' and new.health_status is not null then
        new.status:=case new.health_status when 'blocked' then 'blocked'
          when 'solution_pending' then 'waiting' else 'in_progress' end;
      end if;
      new.progress:=case when new.status='completed' then 100 else 0 end;
    end if;
    if new.status='completed' then new.actual_end:=coalesce(new.actual_end,now()); end if;
  end if;
  return new;
end;
$$;

drop trigger tasks_parent_progress on public.tasks;
create trigger tasks_parent_progress after insert or delete or update of status,health_status on public.tasks
  for each row execute function public.refresh_parent_progress();

-- Normalize leaves first and then all parents. All updates keep dates,
-- project membership, OWNER, private legacy fields and RLS unchanged.
update public.tasks set health_status=health_status where parent_id is not null;
update public.tasks set health_status=health_status where parent_id is null;
commit;
