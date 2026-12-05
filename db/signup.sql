begin;
-- Remember decisions even if an administrator later removes a membership.
create table if not exists public.signup_decisions (
  id uuid primary key references auth.users on delete cascade
);
alter table public.signup_decisions enable row level security;
revoke all on public.signup_decisions from public, anon, authenticated;

create or replace function public.pending_signups()
returns table(id uuid, email text, name text, requested_status text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, left(u.raw_user_meta_data->>'display_name',80),
         case when u.raw_user_meta_data->>'requested_status'='candidate' then 'candidate' else 'supporter' end
  from auth.users u
  where exists(select 1 from public.team_admins a where a.id=auth.uid())
    and u.raw_user_meta_data->>'signup_source'='team_site'
    and u.email_confirmed_at is not null
    and not exists(select 1 from public.members m where m.id=u.id)
    and not exists(select 1 from public.signup_decisions d where d.id=u.id)
  order by u.created_at
$$;

create or replace function public.approve_signup(applicant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.pending_signups() p where p.id=applicant) then
    raise exception 'Заявка недоступна';
  end if;
  insert into public.signup_decisions(id) values(applicant);
  insert into public.members(id) values(applicant) on conflict do nothing;
end $$;
revoke all on function public.pending_signups(),public.approve_signup(uuid) from public,anon;
grant execute on function public.pending_signups(),public.approve_signup(uuid) to authenticated;
commit;
