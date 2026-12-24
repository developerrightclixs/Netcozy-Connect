begin;
-- One row per successful sign-in. The session comes from the verified access
-- token, so members cannot add extra or false rows. Safe to run again.
create table if not exists nc_private.login_events (
 session_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 method text not null check(method in ('PASSWORD','EMAIL_CODE','PASSWORD_RESET','LINKEDIN')),
 device text not null check(char_length(device)<=300),
 created_at timestamptz not null default now()
);
create index if not exists login_events_user on nc_private.login_events(user_id,created_at desc);
create index if not exists login_events_time on nc_private.login_events(created_at desc);
alter table nc_private.login_events enable row level security;
revoke all on nc_private.login_events from public,anon,authenticated;
create or replace function nc_private.session_id() returns uuid language sql stable security definer set search_path='' as $$
 select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid
$$;
create or replace function public.nc_record_login(sign_in_method text, user_agent text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or nc_private.session_id() is null then raise exception 'Authentication required'; end if;
 insert into nc_private.login_events(session_id,user_id,method,device)
 values(nc_private.session_id(),auth.uid(),sign_in_method,left(coalesce(user_agent,''),300))
 on conflict do nothing;
end $$;
-- Members see their own latest sign-ins; administrators can ask for everyone's.
create or replace function public.nc_login_history(everyone boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if everyone and not nc_private.is_admin() then raise exception 'Administrator required'; end if;
 return coalesce((
  select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select e.session_id as id,case when everyone then coalesce(nullif(btrim(p.display_name),''),left(u.raw_user_meta_data->>'display_name',100)) end as name,e.method,e.device,e.created_at,
    e.session_id is not distinct from nc_private.session_id() as current
   from nc_private.login_events e left join public.nc_profiles p on p.id=e.user_id
    left join auth.users u on u.id=e.user_id
   where everyone or e.user_id=auth.uid()
   order by e.created_at desc limit case when everyone then 200 else 20 end
  ) x),'[]'::jsonb);
end $$;
revoke all on function nc_private.session_id() from public,anon,authenticated;
revoke all on function public.nc_record_login(text,text),public.nc_login_history(boolean) from public,anon;
grant execute on function public.nc_record_login(text,text),public.nc_login_history(boolean) to authenticated;
commit;
