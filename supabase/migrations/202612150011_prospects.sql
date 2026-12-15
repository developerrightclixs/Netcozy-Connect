begin;
create table nc_private.prospects (
 id uuid primary key default gen_random_uuid(),
 source text not null check(source in ('Arbeitnow','Airtable')),
 external_id text not null, name text not null, industry text not null,
 kind text not null, link text, email text unique,
 state text not null default 'ready' check(state in ('ready','sending','sent','review')),
 created_at timestamptz default now(), sent_at timestamptz,
 unique(source,external_id),
 check ((source='Arbeitnow' and email is null) or (source='Airtable' and email is not null))
);
revoke all on nc_private.prospects from public, anon, authenticated;
alter table nc_private.prospects enable row level security;

create function public.nc_prospects(action text, items jsonb default '[]', target uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; n int;
begin
 if action='import' then
   perform pg_advisory_xact_lock(921712);
   with candidates as (
    select distinct on (source,coalesce(email,external_id)) *
    from jsonb_to_recordset(items) as r(source text,external_id text,name text,industry text,kind text,link text,email text)
    where not exists (select from nc_private.prospects p where p.email=r.email or (p.source=r.source and p.external_id=r.external_id))
    and not exists (select from auth.users u where lower(u.email)=r.email and u.email_confirmed_at is not null)
    order by source,coalesce(email,external_id),external_id
   ), ranked as (
    select *,row_number() over(partition by source order by external_id) as pos from candidates
   )
   insert into nc_private.prospects(source,external_id,name,industry,kind,link,email)
   select source,external_id,name,industry,kind,link,email from ranked r
   where pos <= 500-(select count(*) from nc_private.prospects p where p.source=r.source)
   on conflict do nothing;
   get diagnostics n=row_count;
   return to_jsonb(n);
 elsif action='list' then
   select jsonb_agg(t order by t.created_at desc,t.id) into result from (
    select p.*,case when m.onboarding_complete then 'onboarded' when m.id is not null then 'registered'
    when p.email is null then 'discovered' else p.state end as status
    from nc_private.prospects p left join lateral (
      select u.id,pr.onboarding_complete from auth.users u left join public.nc_profiles pr on pr.id=u.id
      where lower(u.email)=p.email and u.email_confirmed_at is not null limit 1
    ) m on true
   ) t;
   return coalesce(result,'[]'::jsonb);
 elsif action='claim' then
   update nc_private.prospects p set state='sending'
   where id=target and state='ready' and email is not null
   and not exists(select from auth.users u where lower(u.email)=p.email and u.email_confirmed_at is not null)
   returning to_jsonb(p) into result;
 elsif action in ('sent','review','release') then
   update nc_private.prospects set state=case when action='release' then 'ready' else action end,
   sent_at=case when action='sent' then now() end where id=target and state='sending' returning to_jsonb(id) into result;
 else raise exception 'Unknown prospect operation';
 end if;
 return result;
end $$;
revoke all on function public.nc_prospects(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.nc_prospects(text,jsonb,uuid) to service_role;
commit;
