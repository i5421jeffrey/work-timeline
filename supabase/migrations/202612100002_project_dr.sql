-- Source: DR1-DR7_專案階段與狀態編碼定義.pdf, pp. 2–5.
-- Existing projects remain unclassified: do not infer maturity/health from task progress.
alter table public.projects
  add column dr_stage smallint check (dr_stage between 1 and 7),
  add column dr_status smallint check (dr_status between 1 and 4),
  add column owner_assignee_id uuid,
  add column current_result text not null default '',
  add column next_action text not null default '',
  add column target_date date,
  add column candidate_solutions text not null default '',
  add column decision_date date,
  add column gate_approved_at timestamptz,
  add constraint project_dr_pair check ((dr_stage is null) = (dr_status is null)),
  add constraint project_owner_assignee foreign key (owner_assignee_id, owner_id)
    references public.assignees(id, owner_id);

create function public.guard_project_stage() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.dr_stage is not null then
    if new.dr_stage is null or new.dr_stage < old.dr_stage then
      raise exception 'DR stage cannot move backwards; change health status independently';
    end if;
    if new.dr_stage > old.dr_stage and
      (new.gate_approved_at is null or new.gate_approved_at is not distinct from old.gate_approved_at) then
      raise exception 'Confirm stage Gate approval before advancing DR stage';
    end if;
  end if;
  return new;
end;
$$;
create trigger project_stage_guard before update on public.projects
  for each row execute function public.guard_project_stage();
revoke all on function public.guard_project_stage() from public, anon;
