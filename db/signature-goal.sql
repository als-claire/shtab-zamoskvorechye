begin;
alter table public.progress add column if not exists signature_goal integer check(signature_goal>0);
grant update(signature_goal) on public.progress to authenticated;
commit;
