begin;
-- Members choose their own profile type. Only roles whose listings an admin
-- reviews before publication can be chosen; AGENT and staff roles stay
-- admin-assigned. Safe to run again.
create table if not exists nc_private.role_blocks (
 user_id uuid references auth.users(id) on delete cascade, role text, primary key(user_id,role)
);
alter table nc_private.role_blocks enable row level security;
revoke all on nc_private.role_blocks from public,anon,authenticated;
-- As in shared core, plus: a role removed by an administrator cannot be
-- switched back on by the member until an administrator assigns it again.
create or replace function public.nc_assign_role(subject uuid, wanted_role text, remove_role boolean default false) returns void language plpgsql security definer set search_path='' as $$
begin
 if not nc_private.is_super_admin() then raise exception 'Super admin required'; end if;
 if wanted_role='SUPER_ADMIN' then raise exception 'Super-admin bootstrap is operator-managed'; end if;
 if remove_role then
  delete from public.nc_roles where user_id=subject and role=wanted_role and role<>'MEMBER';
  insert into nc_private.role_blocks values(subject,wanted_role) on conflict do nothing;
 else
  insert into public.nc_roles(user_id,role) values(subject,wanted_role) on conflict do nothing;
  delete from nc_private.role_blocks where user_id=subject and role=wanted_role;
 end if;
end $$;
create or replace function public.nc_set_profile_type(wanted text, enabled boolean) returns text language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if wanted is null or enabled is null or wanted not in ('SELLER','RECRUITER','ORGANIZER') then raise exception 'This profile type cannot be self-selected'; end if;
 if not enabled then
  delete from public.nc_roles where user_id=auth.uid() and role=wanted; return 'ok';
 end if;
 if exists(select from nc_private.role_blocks where user_id=auth.uid() and role=wanted) then return 'blocked'; end if;
 insert into public.nc_roles(user_id,role) values(auth.uid(),wanted) on conflict do nothing;
 return 'ok';
end $$;
revoke all on function public.nc_set_profile_type(text,boolean) from public,anon;
grant execute on function public.nc_set_profile_type(text,boolean) to authenticated;
commit;
