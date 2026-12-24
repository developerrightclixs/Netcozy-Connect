begin;
-- When each member last had the app open. Only the latest time is kept, not a
-- trail of activity. Safe to run again.
create table if not exists nc_private.presence (
 user_id uuid primary key references auth.users(id) on delete cascade,
 last_seen_at timestamptz not null default now(),
 active boolean not null default true
);
alter table nc_private.presence enable row level security;
revoke all on nc_private.presence from public,anon,authenticated;
-- Open pages call this every minute; signing out calls it with false.
create or replace function public.nc_touch_presence(here boolean default true) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 insert into nc_private.presence as p(user_id,active) values(auth.uid(),coalesce(here,true))
 on conflict(user_id) do update set last_seen_at=now(),active=excluded.active
 where p.active<>excluded.active or p.last_seen_at<now()-interval '20 seconds';
end $$;
-- Confirmed members, online first. A page that stops calling counts as offline
-- after 150 seconds, which allows for one missed call.
create or replace function public.nc_members(search text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare wanted text:=lower(btrim(coalesce(search,'')));
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not nc_private.is_admin() then raise exception 'Administrator required'; end if;
 return (
  with everyone as (
   select u.id,coalesce(nullif(btrim(p.display_name),''),left(u.raw_user_meta_data->>'display_name',100)) as name,u.email,s.last_seen_at,
    coalesce(s.active and s.last_seen_at>now()-interval '150 seconds',false) as online
   from auth.users u left join public.nc_profiles p on p.id=u.id left join nc_private.presence s on s.user_id=u.id
   where u.email_confirmed_at is not null and u.email is not null
  ), found as (
   select * from everyone where wanted='' or strpos(lower(coalesce(name,'')),wanted)>0 or strpos(lower(email),wanted)>0
  )
  select jsonb_build_object(
   'online',(select count(*) from everyone where online),
   'total',(select count(*) from everyone),
   'found',(select count(*) from found),
   'members',coalesce((select jsonb_agg(to_jsonb(x) order by x.online desc,x.last_seen_at desc nulls last,x.email) from (
     select * from found order by online desc,last_seen_at desc nulls last,email limit 100
    ) x),'[]'::jsonb))
 );
end $$;
-- Records who asked for the reset, then returns the address to send it to.
create or replace function public.nc_request_password_reset(subject uuid) returns text language plpgsql security definer set search_path='' as $$
declare address text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not nc_private.is_admin() then raise exception 'Administrator required'; end if;
 select email into address from auth.users where id=subject and email_confirmed_at is not null;
 if address is null then raise exception 'Member not found'; end if;
 insert into public.nc_audit(actor_id,action,entity,entity_id) values(auth.uid(),'RESET_REQUESTED','nc_password',subject::text);
 return address;
end $$;
revoke all on function public.nc_touch_presence(boolean),public.nc_members(text),public.nc_request_password_reset(uuid) from public,anon;
grant execute on function public.nc_touch_presence(boolean),public.nc_members(text),public.nc_request_password_reset(uuid) to authenticated;
commit;
