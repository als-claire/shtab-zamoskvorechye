-- Apply once to an existing installation. New installations use schema.sql.
begin;
alter table public.houses
  add column if not exists visit_date date,
  add column if not exists visitors text not null default '' check(length(visitors)<=500);
grant update(visit_date,visitors) on public.houses to authenticated;
commit;
