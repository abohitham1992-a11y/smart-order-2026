create table public.role_invitations (
 email text primary key check (email = lower(email)),
 role public.app_role not null,
 used_at timestamptz
);
grant select, insert, update, delete on public.role_invitations to authenticated;
grant all on public.role_invitations to service_role;
alter table public.role_invitations enable row level security;
create policy "Admins manage role invitations" on public.role_invitations for all to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
insert into public.role_invitations (email, role) values ('abu.hitham.1992@gmail.com', 'admin');
create or replace function public.consume_role_invitation(_user_id uuid, _email text)
returns void language plpgsql security definer set search_path = public as $$
declare _role public.app_role;
begin
 select role into _role from public.role_invitations where email = lower(_email) and used_at is null for update;
 if _role is not null then
  insert into public.user_roles (user_id, role) values (_user_id, _role) on conflict (user_id, role) do nothing;
  update public.role_invitations set used_at = now() where email = lower(_email) and used_at is null;
 end if;
end;
$$;
revoke execute on function public.consume_role_invitation(uuid,text) from public, anon, authenticated;
grant execute on function public.consume_role_invitation(uuid,text) to service_role;