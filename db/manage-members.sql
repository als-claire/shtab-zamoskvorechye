begin;
-- Protect administrators already present when this migration is first applied.
alter table public.team_admins add column if not exists protected boolean not null default true;
alter table public.team_admins alter column protected set default false;
alter table public.profiles add column if not exists removed_at timestamptz;
-- Existing INSERT privileges must not allow users to set the archival field.
revoke insert on public.profiles from authenticated;
grant insert(id,name,status) on public.profiles to authenticated;

create or replace function public.manageable_members()
returns table(id uuid, label text, is_admin boolean, protected boolean)
language sql stable security definer set search_path='' as $$
 select m.id, coalesce(p.name,u.email::text,m.id::text), a.id is not null, coalesce(a.protected,false)
 from public.members m join auth.users u on u.id=m.id
 left join public.profiles p on p.id=m.id left join public.team_admins a on a.id=m.id
 where exists(select 1 from public.team_admins caller where caller.id=auth.uid())
 order by 2,1
$$;

create or replace function public.change_member_access(target uuid, operation text)
returns void language plpgsql security definer set search_path='' as $$
begin
 lock table public.team_admins in share row exclusive mode;
 if not exists(select 1 from public.team_admins where id=auth.uid()) then
   raise exception 'Требуются права администратора';
 end if;
 if target=auth.uid() or exists(select 1 from public.team_admins where id=target and protected) then
   raise exception 'Изменение прав этого администратора запрещено';
 end if;
 perform 1 from public.members where id=target for update;
 if not found then raise exception 'Участник уже исключён'; end if;
 case operation
 when 'grant' then insert into public.team_admins(id) values(target) on conflict do nothing;
 when 'demote' then delete from public.team_admins where id=target;
 when 'remove' then
   insert into public.signup_decisions(id) values(target) on conflict do nothing;
   update public.profiles set removed_at=now() where id=target;
   delete from public.members where id=target;
 else raise exception 'Неизвестное действие';
 end case;
end $$;

create or replace function public.check_house_team() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.visited then new.visitor_ids='{}'; end if;
 if cardinality(new.visitor_ids) <> (select count(*) from public.profiles p where p.id=any(new.visitor_ids)
   and (p.removed_at is null or p.id=any(old.visitor_ids))) then
   raise exception 'Проверьте участников обхода';
 end if;
 return new;
end $$;
revoke all on function public.manageable_members(),public.change_member_access(uuid,text) from public,anon;
grant execute on function public.manageable_members(),public.change_member_access(uuid,text) to authenticated;
commit;
