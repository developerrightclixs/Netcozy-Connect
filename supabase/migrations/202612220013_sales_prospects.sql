begin;
-- SALES: limited back-office role. Sales reps add and invite only their own
-- contacts; ADMIN/SUPER_ADMIN keep full prospect access and SUPER_ADMIN alone
-- grants or revokes the role (nc_assign_role).
alter table public.nc_roles
 drop constraint nc_roles_role_check,
 add constraint nc_roles_role_check check(role in ('MEMBER','RECRUITER','SELLER','AGENT','PARTNER_COMPANY','ORGANIZER','SALES','ADMIN','SUPER_ADMIN'));

-- Owner of a prospect. Null = company pool (sources and admin entries).
-- Deleting a rep's account returns their prospects to the company pool.
alter table nc_private.prospects add column owner_id uuid references auth.users(id) on delete set null;
create index prospects_owner_idx on nc_private.prospects(owner_id, created_at);
create index prospects_sent_idx on nc_private.prospects(sent_at);

drop function public.nc_prospects(text,jsonb,uuid);
-- actor: null = administrative scope (all prospects); otherwise the Sales rep
-- whose own prospects are visible. Only the server (service_role) may call
-- this, after checking the caller's roles.
create function public.nc_prospects(action text, items jsonb default '[]', target uuid default null, actor uuid default null, daily_cap int default 400)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; n int;
begin
 if action='import' then
   perform pg_advisory_xact_lock(921712);
   with candidates as (
    select distinct on (source,coalesce(email,external_id)) *
    from jsonb_to_recordset(items) as r(source text,external_id text,name text,industry text,kind text,link text,email text)
    where (actor is null or r.source='Manual')
    and not exists (select from nc_private.prospects p where p.email=r.email or (p.source=r.source and p.external_id=r.external_id))
    and not exists (select from auth.users u where lower(u.email)=r.email and u.email_confirmed_at is not null)
    order by source,coalesce(email,external_id),external_id
   ), ranked as (
    select *,row_number() over(partition by source order by external_id) as pos from candidates
   )
   insert into nc_private.prospects(source,external_id,name,industry,kind,link,email,owner_id)
   select source,external_id,name,industry,kind,link,email,actor from ranked r
   where pos <= case when actor is null
     then 500-(select count(*) from nc_private.prospects p where p.source=r.source and p.owner_id is null)
     else 500-(select count(*) from nc_private.prospects p where p.owner_id=actor and p.created_at>now()-interval '7 days') end
   on conflict do nothing;
   get diagnostics n=row_count;
   return to_jsonb(n);
 elsif action='list' then
   select jsonb_agg(t order by t.created_at desc,t.id) into result from (
    select p.*,o.email as added_by,case when m.onboarding_complete then 'onboarded' when m.id is not null then 'registered'
    when p.email is null then 'discovered' else p.state end as status
    from nc_private.prospects p left join auth.users o on o.id=p.owner_id
    left join lateral (
      select u.id,pr.onboarding_complete from auth.users u left join public.nc_profiles pr on pr.id=u.id
      where lower(u.email)=p.email and u.email_confirmed_at is not null limit 1
    ) m on true
    where actor is null or p.owner_id=actor
   ) t;
   return coalesce(result,'[]'::jsonb);
 elsif action='claim' then
   -- One Gmail account sends every invitation, so the cap is global.
   perform pg_advisory_xact_lock(921713);
   if (select count(*) from nc_private.prospects where state='sending' or sent_at>now()-interval '1 day')>=daily_cap then
     return to_jsonb('limit'::text);
   end if;
   update nc_private.prospects p set state='sending'
   where id=target and state='ready' and email is not null and (actor is null or p.owner_id=actor)
   and not exists(select from auth.users u where lower(u.email)=p.email and u.email_confirmed_at is not null)
   returning to_jsonb(p) into result;
 elsif action in ('sent','review','release') then
   update nc_private.prospects set state=case when action='release' then 'ready' else action end,
   sent_at=case when action='sent' then now() end where id=target and state='sending' and (actor is null or owner_id=actor) returning to_jsonb(id) into result;
 else raise exception 'Unknown prospect operation';
 end if;
 return result;
end $$;
revoke all on function public.nc_prospects(text,jsonb,uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.nc_prospects(text,jsonb,uuid,uuid,int) to service_role;
commit;
