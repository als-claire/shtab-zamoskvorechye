begin;
alter table public.team_work
  add column if not exists addresses text not null default '' check(length(addresses)<=1500),
  add column if not exists details text not null default '' check(length(details)<=3000);
grant delete on public.team_work to authenticated;
drop policy if exists admin_delete_work on public.team_work;
create policy admin_delete_work on public.team_work for delete to authenticated
  using(exists(select 1 from public.team_admins where id=auth.uid()));

create table if not exists public.work_tasks(
  id uuid primary key,
  title text not null check(length(btrim(title)) between 1 and 150),
  description text not null default '' check(length(description)<=3000),
  address text not null default '' check(length(address)<=1500),
  points integer not null check(points between 0 and 1000000),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references public.profiles,
  participants uuid[] not null default '{}',
  submitted_by uuid references public.profiles,
  reviewed_by uuid references public.profiles,
  recipients uuid[] not null default '{}'
);
alter table public.work_tasks enable row level security;
revoke all on public.work_tasks from public,anon,authenticated;
grant select,insert(id,title,description,address,points) on public.work_tasks to authenticated;
drop policy if exists member_read_tasks on public.work_tasks;
create policy member_read_tasks on public.work_tasks for select to authenticated using(exists(select 1 from public.members where id=auth.uid()));
drop policy if exists admin_create_tasks on public.work_tasks;
create policy admin_create_tasks on public.work_tasks for insert to authenticated with check(exists(select 1 from public.team_admins where id=auth.uid()));
create or replace function public.act_on_task(task_id uuid, action text, selected uuid[] default '{}') returns void
language plpgsql security definer set search_path='' as $$
declare t public.work_tasks%rowtype; actor uuid := auth.uid();
begin
  if not exists(select 1 from public.members where id=actor) or not exists(select 1 from public.profiles where id=actor) then raise exception 'Требуется доступ в штаб'; end if;
  select * into strict t from public.work_tasks where id=task_id for update;
  if t.reviewed_by is not null then raise exception 'Задача уже принята'; end if;
  case action
    when 'join' then
      if t.submitted_by is not null then raise exception 'Задача уже сдана'; end if;
      if not actor=any(t.participants) then update public.work_tasks set participants=array_append(participants,actor) where id=task_id; end if;
    when 'submit' then
      if not actor=any(t.participants) then raise exception 'Сначала возьмите задачу'; end if;
      if t.submitted_by is null then update public.work_tasks set submitted_by=actor where id=task_id; end if;
    when 'accept' then
      if not exists(select 1 from public.team_admins where id=actor) then raise exception 'Требуются права администратора'; end if;
      if t.submitted_by is null then raise exception 'Задачу ещё не сдали'; end if;
      if selected is null or array_position(selected,null::uuid) is not null or not selected <@ t.participants then raise exception 'Проверьте получателей'; end if;
      update public.work_tasks set reviewed_by=actor,recipients=array(select distinct unnest(selected)) where id=task_id;
    else raise exception 'Неизвестное действие';
  end case;
end $$;
revoke all on function public.act_on_task(uuid,text,uuid[]) from public,anon;
grant execute on function public.act_on_task(uuid,text,uuid[]) to authenticated;
grant delete on public.work_tasks to authenticated;
drop policy if exists admin_delete_completed_task on public.work_tasks;
create policy admin_delete_completed_task on public.work_tasks for delete to authenticated
  using(submitted_by is not null and exists(select 1 from public.team_admins where id=auth.uid()));
commit;
