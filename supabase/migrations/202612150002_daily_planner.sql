-- Apply after 202612150001_daily_tasks.sql and before publishing the planner.
begin;

create table public.daily_plans (
  id uuid primary key,
  owner_id uuid not null default auth.uid(),
  dispatcher_id uuid,
  deadline_choice text not null check (deadline_choice in
    ('immediate','asap','today','three_days','this_week','next_week','inactive')),
  due_at timestamptz,
  estimate_minutes integer check (estimate_minutes between 1 and 60000),
  remaining_minutes integer check (remaining_minutes between 0 and estimate_minutes),
  progress_percent integer not null default 0 check (progress_percent between 0 and 100),
  completed_parts integer not null default 0 check (completed_parts >= 0),
  completed_segments jsonb not null default '[]' check (jsonb_typeof(completed_segments) = 'array'),
  paused boolean not null default false,
  started_at timestamptz,
  note text not null default '' check (char_length(note) <= 10000),
  foreign key (id,owner_id) references public.tasks(id,owner_id) on delete cascade,
  foreign key (dispatcher_id,owner_id) references public.assignees(id,owner_id) on delete set null (dispatcher_id),
  check ((estimate_minutes is null) = (remaining_minutes is null)),
  check (deadline_choice <> 'inactive' or due_at is null)
);

create table public.fixed_events (
  id uuid primary key,
  owner_id uuid not null default auth.uid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  date date not null,
  start_minute integer not null check (start_minute between 0 and 1439),
  end_minute integer not null check (end_minute between 1 and 1440 and end_minute > start_minute),
  note text not null default '' check (char_length(note) <= 10000),
  weekdays integer[] not null default '{}' check (weekdays <@ array[0,1,2,3,4,5,6] and array_position(weekdays,null) is null),
  repeat_until date check (repeat_until >= date),
  exceptions jsonb not null default '{}' check (jsonb_typeof(exceptions) = 'object')
);

alter table public.daily_plans enable row level security;
alter table public.fixed_events enable row level security;
create policy own_daily_plans on public.daily_plans for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.tasks where tasks.id=daily_plans.id and tasks.task_kind='daily'
  ));
create policy own_fixed_events on public.fixed_events for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.daily_plans,public.fixed_events from public,anon;
grant select,insert,update,delete on public.daily_plans,public.fixed_events to authenticated;

-- Save task + planner metadata together. Leave the existing Gantt RPC unchanged.
create function public.save_daily_plan(task_data jsonb, plan_data jsonb, update_task boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  task_uuid uuid := (task_data->>'id')::uuid;
  plan public.daily_plans;
begin
  if auth.uid() is null or task_uuid is null or task_data->>'task_kind' is distinct from 'daily' then
    raise exception 'Daily task required';
  end if;
  if update_task then perform public.save_task(task_data); end if;
  if not exists (select 1 from public.tasks where id=task_uuid and task_kind='daily') then
    raise exception 'Daily task not accessible';
  end if;
  plan := jsonb_populate_record(null::public.daily_plans,plan_data);
  insert into public.daily_plans (
    id,dispatcher_id,deadline_choice,due_at,estimate_minutes,remaining_minutes,
    progress_percent,completed_parts,completed_segments,paused,started_at,note
  ) values (
    task_uuid,plan.dispatcher_id,plan.deadline_choice,plan.due_at,plan.estimate_minutes,plan.remaining_minutes,
    plan.progress_percent,plan.completed_parts,plan.completed_segments,plan.paused,plan.started_at,plan.note
  ) on conflict (id) do update set
    dispatcher_id=excluded.dispatcher_id,deadline_choice=excluded.deadline_choice,due_at=excluded.due_at,
    estimate_minutes=excluded.estimate_minutes,remaining_minutes=excluded.remaining_minutes,
    progress_percent=excluded.progress_percent,completed_parts=excluded.completed_parts,completed_segments=excluded.completed_segments,
    paused=excluded.paused,started_at=excluded.started_at,note=excluded.note;
end;
$$;
revoke all on function public.save_daily_plan(jsonb,jsonb,boolean) from public,anon;
grant execute on function public.save_daily_plan(jsonb,jsonb,boolean) to authenticated;
commit;
