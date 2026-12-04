begin;
create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 80),
 status text not null check(status in ('candidate','supporter'))
);
create unique index profiles_names on public.profiles(lower(btrim(name)));
create table public.team_admins(id uuid primary key references public.members on delete cascade);
create table public.team_work (
 id uuid primary key, user_id uuid not null references public.profiles on delete cascade,
 day date not null, kind text not null check(kind in ('Газеты','Другие материалы','Иная работа')),
 hours numeric(5,2) not null check(hours>0 and hours<=24)
);
alter table public.houses add column visitor_ids uuid[] not null default '{}';
grant update(visitor_ids) on public.houses to authenticated;
create function public.check_house_team() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.visited then new.visitor_ids='{}'; end if;
 if cardinality(new.visitor_ids) <> (select count(*) from public.profiles p where p.id=any(new.visitor_ids)) then
   raise exception 'Invalid visit participants';
 end if;
 return new;
end $$;
create trigger check_house_team before update of visited,visitor_ids on public.houses
 for each row execute function public.check_house_team();
alter table public.profiles enable row level security;
alter table public.team_work enable row level security;
alter table public.team_admins enable row level security;
revoke all on public.profiles,public.team_work,public.team_admins from public,anon,authenticated;
grant select,insert on public.profiles,public.team_work to authenticated;
grant update(status) on public.profiles to authenticated;
grant select on public.team_admins to authenticated;
create policy own_admin on public.team_admins for select to authenticated using(id=(select auth.uid()));
create policy read_profiles on public.profiles for select to authenticated using(exists(select 1 from public.members));
create policy register_self on public.profiles for insert to authenticated with check(id=(select auth.uid()) and exists(select 1 from public.members));
create policy change_status on public.profiles for update to authenticated using(exists(select 1 from public.team_admins)) with check(exists(select 1 from public.team_admins));
create policy read_work on public.team_work for select to authenticated using(exists(select 1 from public.members));
create policy add_own_work on public.team_work for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.members));
commit;
