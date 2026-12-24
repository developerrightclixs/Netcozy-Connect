begin;
-- Daily counts for the Analytics page, from records the app already keeps.
-- Members get their own activity; administrators can ask for everyone's.
-- Days are UTC. Safe to run again.
create or replace function public.nc_analytics(days int default 30, everyone boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare
 me uuid:=auth.uid(); whole boolean:=coalesce(everyone,false);
 start_day date:=nc_private.utc_day()-days+1; prior_day date:=nc_private.utc_day()-2*days+1;
begin
 if me is null then raise exception 'Authentication required'; end if;
 if whole and not nc_private.is_admin() then raise exception 'Administrator required'; end if;
 if days is null or days not in (7,30,90) then raise exception 'Unsupported period'; end if;
 return (
  with responses as materialized (
   select listing_id,created_at from public.nc_market_inquiries where whole or owner_id=me
   union all select listing_id,created_at from public.nc_talent_applications where whole or recruiter_id=me
   union all select listing_id,created_at from public.nc_event_orders where status='CONFIRMED' and organizer_id is not null and (whole or organizer_id=me)
  ), visits as materialized (
   select l.listing_id,c.created_at from nc_private.partner_clicks c join nc_private.partner_links l on l.id=c.link_id where whole or l.owner_id=me
  ), invited as materialized (
   select referrer_id,purpose,created_at,rewarded_at from nc_private.referrals where whole or referrer_id=me
  ), events(kind,at) as (
   select 'responses',created_at from responses
   union all select 'visits',created_at from visits
   union all select 'referrals',created_at from invited
   union all select 'signups',p.created_at from public.nc_profiles p join auth.users u on u.id=p.id where whole and u.email_confirmed_at is not null
   union all select 'signins',created_at from nc_private.login_events where whole
   union all select 'listings',created_at from public.nc_market_listings where whole and owner_id is not null
  ), counted as (
   select kind,(at at time zone 'utc')::date as on_day,count(*)::int as n from events
   where at>=prior_day::timestamp at time zone 'utc' group by 1,2
  ), listed as (
   select m.id,m.title,m.module,m.status,case when whole then coalesce(nullif(btrim(p.display_name),''),nullif(left(btrim(u.raw_user_meta_data->>'display_name'),100),''),'New member') end as owner,
    (select count(*) from responses r where r.listing_id=m.id and r.created_at>=start_day::timestamp at time zone 'utc') as responses,
    (select count(*) from visits v where v.listing_id=m.id and v.created_at>=start_day::timestamp at time zone 'utc') as visits
   from public.nc_market_listings m left join public.nc_profiles p on p.id=m.owner_id left join auth.users u on u.id=m.owner_id
   where m.owner_id is not null and m.status<>'ARCHIVED' and (whole or m.owner_id=me)
  )
  select jsonb_build_object(
   'start',start_day,
   'signins_since',case when whole then (select min(created_at) from nc_private.login_events) end,
   'totals',case when whole then jsonb_build_object(
     'members',(select count(*) from auth.users where email_confirmed_at is not null),
     'onboarded',(select count(*) from public.nc_profiles where onboarding_complete)) else '{}'::jsonb end
    ||jsonb_build_object(
     'published',(select count(*) from listed where status='PUBLISHED'),
     'joined',(select count(*) from invited),
     'completed',(select count(*) from invited where rewarded_at is not null)),
   'series',(select jsonb_object_agg(k.kind,jsonb_build_object(
     'daily',(select jsonb_agg(coalesce(c.n,0) order by d.i) from generate_series(0,days-1) as d(i) left join counted c on c.kind=k.kind and c.on_day=start_day+d.i),
     'previous',(select coalesce(sum(c.n),0) from counted c where c.kind=k.kind and c.on_day<start_day)))
    from unnest(case when whole then array['signups','signins','listings','responses','visits','referrals'] else array['responses','visits','referrals'] end) as k(kind)),
   'listings',coalesce((select jsonb_agg(to_jsonb(x) order by x.responses+x.visits desc,x.title,x.id) from (select * from listed order by responses+visits desc,title,id limit 20) x),'[]'::jsonb),
   'purposes',coalesce((select jsonb_agg(to_jsonb(x) order by x.people desc,x.purpose) from (select purpose,count(*) as people,count(rewarded_at) as completed from invited where created_at>=start_day::timestamp at time zone 'utc' group by purpose) x),'[]'::jsonb),
   'referrers',case when whole then coalesce((select jsonb_agg(to_jsonb(x) order by x.people desc,x.name,x.id) from (
     select i.referrer_id as id,coalesce(nullif(btrim(p.display_name),''),nullif(left(btrim(u.raw_user_meta_data->>'display_name'),100),''),'New member') as name,count(*) as people,count(i.rewarded_at) as completed
     from invited i left join public.nc_profiles p on p.id=i.referrer_id left join auth.users u on u.id=i.referrer_id where i.created_at>=start_day::timestamp at time zone 'utc'
     group by 1,2 order by 3 desc,2,1 limit 10) x),'[]'::jsonb) end)
 );
end $$;
revoke all on function public.nc_analytics(int,boolean) from public,anon;
grant execute on function public.nc_analytics(int,boolean) to authenticated;
commit;
