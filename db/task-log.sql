begin;
grant delete on public.work_tasks to authenticated;
drop policy if exists admin_delete_completed_task on public.work_tasks;
create policy admin_delete_completed_task on public.work_tasks for delete to authenticated
  using(submitted_by is not null and exists(select 1 from public.team_admins where id=auth.uid()));
commit;
