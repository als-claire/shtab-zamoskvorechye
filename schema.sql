begin;
create table public.members (id uuid primary key references auth.users on delete cascade);
alter table public.members enable row level security;
revoke all on public.members from public, anon, authenticated;
grant select on public.members to authenticated;
create policy own_membership on public.members for select to authenticated using (id = (select auth.uid()));

create table public.houses (
 id bigint generated always as identity primary key,
 address text unique not null,
 lat double precision check(lat between -90 and 90), lng double precision check(lng between -180 and 180),
 visited boolean not null default false, note text not null default '' check(length(note)<=2000),
 visit_date date, visitors text not null default '' check(length(visitors)<=500),
 version integer not null default 0,
 check ((lat is null) = (lng is null))
);
create table public.progress (id int primary key check(id=1), signatures integer check(signatures>=0), signature_goal integer check(signature_goal>0));
insert into public.progress(id, signatures) values(1,null);
alter table public.houses enable row level security;
alter table public.progress enable row level security;
revoke all on public.houses,public.progress from public,anon,authenticated;
grant select on public.houses,public.progress to authenticated;
grant update(visited,note,version,visit_date,visitors) on public.houses to authenticated;
grant update(signatures,signature_goal) on public.progress to authenticated;
create policy team_houses on public.houses to authenticated using (exists(select 1 from public.members));
create policy team_progress on public.progress to authenticated using (exists(select 1 from public.members));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('materials','materials',false,20971520,array['application/pdf','image/jpeg','image/png','image/webp']);
create policy team_files_read on storage.objects for select to authenticated using(bucket_id='materials' and exists(select 1 from public.members));
create policy team_files_add on storage.objects for insert to authenticated with check(bucket_id='materials' and exists(select 1 from public.members));
commit;
