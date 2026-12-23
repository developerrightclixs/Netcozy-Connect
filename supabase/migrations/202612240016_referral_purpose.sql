begin;
-- Referral links can say what the new member is joining for (yachts, jobs...).
-- Apply after 202612240015_credits.sql. Safe to run again.
alter table nc_private.referrals add column if not exists purpose text;
-- link_referral below is the only writer and holds the list of purposes.
alter table nc_private.referrals drop constraint if exists referrals_purpose_check;
drop function if exists nc_private.link_referral(uuid,text);
-- Unknown purposes are dropped rather than rejected: a bad link must not stop signup.
create or replace function nc_private.link_referral(subject uuid, ref_code text, wanted text) returns void language sql security definer set search_path='' as $$
 insert into nc_private.referrals(referred_id,referrer_id,purpose)
 select subject,c.user_id,case when wanted in ('yachts','sell-yachts','aircraft','sell-aircraft','vehicles','sell-vehicles','real-estate','sell-real-estate','events','jobs') then wanted end
 from nc_private.referral_codes c
 where c.code=upper(btrim(ref_code)) and c.user_id<>subject
 and not exists(select from public.nc_profiles p where p.id=subject and p.onboarding_complete)
 on conflict do nothing
$$;
create or replace function nc_private.new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.nc_profiles(id) values(new.id);
 insert into public.nc_roles(user_id,role) values(new.id,'MEMBER');
 perform nc_private.link_referral(new.id,new.raw_user_meta_data->>'referral_code',new.raw_user_meta_data->>'referral_purpose');
 return new;
end $$;
drop function if exists public.nc_claim_referral(text);
create or replace function public.nc_claim_referral(ref_code text, purpose text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 perform nc_private.link_referral(auth.uid(),ref_code,purpose);
end $$;
-- Unchanged except that each referral now includes its purpose.
create or replace function public.nc_credit_admin(input jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not nc_private.is_admin() then raise exception 'Administrator required'; end if;
 if input->>'action'='reward' then
  update nc_private.credit_settings set referral_credits=(input->>'referral_credits')::int;
 elsif input->>'action'='feature' then
  update nc_private.credit_features set free_per_day=(input->>'free_per_day')::int,extra_per_credit=(input->>'extra_per_credit')::int where id=input->>'id';
 elsif input->>'action'='review' then
  update nc_private.partner_links set status=input->>'status' where id=(input->>'id')::uuid and input->>'status' in ('APPROVED','REJECTED');
 elsif input is not null then raise exception 'Unknown credit operation';
 end if;
 return jsonb_build_object(
  'referral_credits',(select referral_credits from nc_private.credit_settings),
  'features',(select jsonb_agg(to_jsonb(f) order by f.id) from nc_private.credit_features f),
  'referrals',coalesce((select jsonb_agg(r) from (select r.referred_id as id,a.display_name as referrer,b.display_name as referred,r.created_at,r.rewarded_at,r.purpose
   from nc_private.referrals r left join public.nc_profiles a on a.id=r.referrer_id left join public.nc_profiles b on b.id=r.referred_id order by r.created_at desc limit 200) r),'[]'),
  'links',coalesce((select jsonb_agg(l) from (select l.id,l.title,l.url,l.category,l.status,p.display_name as owner,m.title as listing,
    (select count(*) from nc_private.partner_clicks c where c.link_id=l.id) as clicks
   from nc_private.partner_links l join public.nc_market_listings m on m.id=l.listing_id left join public.nc_profiles p on p.id=l.owner_id
   order by l.status='PENDING' desc,l.created_at desc limit 200) l),'[]'),
  'clicks',coalesce((select jsonb_agg(c) from (select c.id,l.title,p.display_name as person,c.created_at
   from nc_private.partner_clicks c join nc_private.partner_links l on l.id=c.link_id left join public.nc_profiles p on p.id=c.user_id order by c.id desc limit 100) c),'[]'));
end $$;
revoke all on function nc_private.link_referral(uuid,text,text) from public,anon,authenticated;
revoke all on function public.nc_claim_referral(text,text) from public,anon;
grant execute on function public.nc_claim_referral(text,text) to authenticated;
commit;
