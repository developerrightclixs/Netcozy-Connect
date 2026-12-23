begin;
-- Referral credits, per-user daily limits and tracked partner links.
-- All records are private: users reach them only through the functions below,
-- so nobody can write their own balance. Credits have no cash value here.
create table nc_private.credit_settings (
 id int primary key default 1 check(id=1), referral_credits int not null default 10 check(referral_credits between 0 and 10000)
);
insert into nc_private.credit_settings default values;
create table nc_private.credit_features (
 id text primary key, label text not null,
 free_per_day int not null check(free_per_day between 0 and 100000),
 extra_per_credit int not null check(extra_per_credit between 1 and 100000)
);
insert into nc_private.credit_features values('invitations','Invitation emails',20,5);
create table nc_private.referral_codes (
 user_id uuid primary key references auth.users(id) on delete cascade, code text not null unique
);
create table nc_private.referrals (
 referred_id uuid primary key references auth.users(id) on delete cascade,
 referrer_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), rewarded_at timestamptz, check(referred_id<>referrer_id)
);
create index referrals_referrer_idx on nc_private.referrals(referrer_id);
-- Append-only. The balance is always the sum of a user's entries.
create table nc_private.credit_ledger (
 id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
 amount int not null check(amount<>0), detail text not null, created_at timestamptz not null default now()
);
create index credit_ledger_user_idx on nc_private.credit_ledger(user_id,id desc);
create table nc_private.feature_usage (
 user_id uuid references auth.users(id) on delete cascade, feature text references nc_private.credit_features(id),
 day date, used int not null check(used>=0), primary key(user_id,feature,day)
);
-- Extra uses bought with credits. They do not expire.
create table nc_private.feature_extras (
 user_id uuid references auth.users(id) on delete cascade, feature text references nc_private.credit_features(id),
 remaining int not null check(remaining>=0), primary key(user_id,feature)
);
create table nc_private.partner_links (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 listing_id uuid not null references public.nc_market_listings(id) on delete cascade,
 title text not null check(length(btrim(title)) between 3 and 100),
 category text not null check(category in ('TICKETS','TRAVEL','REAL_ESTATE','OTHER')),
 url text not null check(length(url)<=500 and url ~ '^https://[^/@\s\\]+(/\S*)?$'),
 status text not null default 'PENDING' check(status in ('PENDING','APPROVED','REJECTED')), created_at timestamptz not null default now()
);
create index partner_links_listing_idx on nc_private.partner_links(listing_id);
create index partner_links_owner_idx on nc_private.partner_links(owner_id);
create table nc_private.partner_clicks (
 id bigint generated always as identity primary key, link_id uuid not null references nc_private.partner_links(id) on delete cascade,
 user_id uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index partner_clicks_link_idx on nc_private.partner_clicks(link_id);
do $$ declare t text; begin
 foreach t in array array['credit_settings','credit_features','referral_codes','referrals','credit_ledger','feature_usage','feature_extras','partner_links','partner_clicks'] loop
  execute format('alter table nc_private.%I enable row level security',t);
  execute format('revoke all on nc_private.%I from public,anon,authenticated',t);
 end loop;
 foreach t in array array['credit_settings','credit_features','partner_links'] loop
  execute format('create trigger nc_credit_audit after insert or update or delete on nc_private.%I for each row execute function nc_private.audit_change()',t);
 end loop;
end $$;

create function nc_private.utc_day() returns date language sql stable set search_path='' as $$ select (now() at time zone 'utc')::date $$;
create function nc_private.credit_balance(subject uuid) returns int language sql stable security definer set search_path='' as $$
 select coalesce(sum(amount),0)::int from nc_private.credit_ledger where user_id=subject
$$;
-- Unknown codes, self-referrals and repeat claims are ignored, never an error:
-- a bad link must not stop anyone from signing up.
create function nc_private.link_referral(subject uuid, ref_code text) returns void language sql security definer set search_path='' as $$
 insert into nc_private.referrals(referred_id,referrer_id)
 select subject,c.user_id from nc_private.referral_codes c
 where c.code=upper(btrim(ref_code)) and c.user_id<>subject
 and not exists(select from public.nc_profiles p where p.id=subject and p.onboarding_complete)
 on conflict do nothing
$$;
create function nc_private.award_referral(subject uuid) returns void language plpgsql security definer set search_path='' as $$
declare giver uuid; reward int;
begin
 if not exists(select from auth.users where id=subject and email_confirmed_at is not null) then return; end if;
 update nc_private.referrals set rewarded_at=now() where referred_id=subject and rewarded_at is null returning referrer_id into giver;
 select referral_credits into reward from nc_private.credit_settings;
 if giver is not null and reward>0 then
  insert into nc_private.credit_ledger(user_id,amount,detail) values(giver,reward,'Referral completed onboarding');
 end if;
end $$;
create or replace function nc_private.new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.nc_profiles(id) values(new.id);
 insert into public.nc_roles(user_id,role) values(new.id,'MEMBER');
 perform nc_private.link_referral(new.id,new.raw_user_meta_data->>'referral_code');
 return new;
end $$;
-- Unchanged from shared core except for the final referral award.
create or replace function public.nc_complete_onboarding(input jsonb) returns void language plpgsql security definer set search_path='' as $$
declare subject uuid:=auth.uid();
begin
 if subject is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.nc_identity_checks where owner_id=subject and provider='DEMO' and status='DEMO_PASSED') then raise exception 'Complete the clearly labelled demo identity step first'; end if;
 if input->>'matching_consent' is distinct from 'true' then raise exception 'Explicit matching consent required'; end if;
 update public.nc_profiles set display_name=input->>'display_name',headline=input->>'headline',region=input->>'region',skills=array(select jsonb_array_elements_text(input->'skills')),linkedin_url=input->>'linkedin_url',onboarding_complete=true where id=subject;
 insert into public.nc_goals(id,owner_id,industry,intent,target_intent,title,region,skills) values((input->>'goal_id')::uuid,subject,input->>'industry',input->>'intent',input->>'target_intent',input->>'title',input->>'region',array(select jsonb_array_elements_text(input->'skills'))) on conflict(id) do nothing;
 if not exists(select 1 from public.nc_goals where id=(input->>'goal_id')::uuid and owner_id=subject) then raise exception 'Goal ownership required'; end if;
 insert into public.nc_consents(owner_id,purpose,channel,granted) values(subject,'matching','platform',true);
 perform nc_private.award_referral(subject);
end $$;
-- Used after LinkedIn signup, where the code cannot travel with the account.
create function public.nc_claim_referral(ref_code text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 perform nc_private.link_referral(auth.uid(),ref_code);
end $$;

create function public.nc_credit_overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'Authentication required'; end if;
 insert into nc_private.referral_codes(user_id,code) values(me,upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))) on conflict(user_id) do nothing;
 return jsonb_build_object(
  'code',(select code from nc_private.referral_codes where user_id=me),
  'balance',nc_private.credit_balance(me),
  'referral_credits',(select referral_credits from nc_private.credit_settings),
  'joined',(select count(*) from nc_private.referrals where referrer_id=me),
  'completed',(select count(*) from nc_private.referrals where referrer_id=me and rewarded_at is not null),
  'history',coalesce((select jsonb_agg(h order by h.id desc) from (select id,amount,detail,created_at from nc_private.credit_ledger where user_id=me order by id desc limit 50) h),'[]'),
  'features',(select jsonb_agg(jsonb_build_object('id',f.id,'label',f.label,'free_per_day',f.free_per_day,'extra_per_credit',f.extra_per_credit,'used',coalesce(u.used,0),'extra',coalesce(e.remaining,0)) order by f.id)
   from nc_private.credit_features f
   left join nc_private.feature_usage u on u.feature=f.id and u.user_id=me and u.day=nc_private.utc_day()
   left join nc_private.feature_extras e on e.feature=f.id and e.user_id=me),
  'listings',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by title) from public.nc_market_listings where owner_id=me and status='PUBLISHED'),'[]'),
  'links',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'url',l.url,'category',l.category,'status',l.status,'listing',m.title,
    'clicks',(select count(*) from nc_private.partner_clicks c where c.link_id=l.id),
    'people',(select count(distinct c.user_id) from nc_private.partner_clicks c where c.link_id=l.id)) order by l.created_at desc)
   from nc_private.partner_links l join public.nc_market_listings m on m.id=l.listing_id where l.owner_id=me),'[]'));
end $$;
create function public.nc_spend_credits(feature_id text, credits int) returns text language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); f nc_private.credit_features;
begin
 if me is null then raise exception 'Authentication required'; end if;
 if credits is null or credits not between 1 and 1000 then raise exception 'Invalid credit amount'; end if;
 select * into strict f from nc_private.credit_features where id=feature_id;
 -- Serialises this user's spending so two requests cannot use the same credits.
 perform pg_advisory_xact_lock(921715,hashtext(me::text));
 if nc_private.credit_balance(me)<credits then return 'insufficient'; end if;
 insert into nc_private.credit_ledger(user_id,amount,detail) values(me,-credits,f.label||': '||credits*f.extra_per_credit||' extra');
 insert into nc_private.feature_extras values(me,f.id,credits*f.extra_per_credit)
 on conflict(user_id,feature) do update set remaining=nc_private.feature_extras.remaining+excluded.remaining;
 return 'ok';
end $$;

-- Server only. Takes one use: today's free allowance first, then extras.
-- Returns 'free', 'extra' or 'limit'; pass the first two back to undo.
create function public.nc_use_feature(subject uuid, feature_id text, undo text default null) returns text language plpgsql security definer set search_path='' as $$
declare allowance int; today date:=nc_private.utc_day();
begin
 select free_per_day into strict allowance from nc_private.credit_features where id=feature_id;
 if undo='free' then
  update nc_private.feature_usage set used=used-1 where user_id=subject and feature=feature_id and day=today and used>0; return 'undone';
 elsif undo='extra' then
  update nc_private.feature_extras set remaining=remaining+1 where user_id=subject and feature=feature_id; return 'undone';
 end if;
 insert into nc_private.feature_usage values(subject,feature_id,today,0) on conflict do nothing;
 update nc_private.feature_usage set used=used+1 where user_id=subject and feature=feature_id and day=today and used<allowance;
 if found then return 'free'; end if;
 update nc_private.feature_extras set remaining=remaining-1 where user_id=subject and feature=feature_id and remaining>0;
 if found then return 'extra'; end if;
 return 'limit';
end $$;

create function public.nc_partner_link(input jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'Authentication required'; end if;
 if input->>'remove' is not null then
  delete from nc_private.partner_links where id=(input->>'remove')::uuid and owner_id=me; return;
 end if;
 if not exists(select from public.nc_market_listings where id=(input->>'listing_id')::uuid and owner_id=me and status='PUBLISHED') then raise exception 'Published listing ownership required'; end if;
 perform pg_advisory_xact_lock(921716,hashtext(me::text));
 if (select count(*) from nc_private.partner_links where owner_id=me)>=50 then raise exception 'Partner link limit reached'; end if;
 insert into nc_private.partner_links(owner_id,listing_id,title,category,url) values(me,(input->>'listing_id')::uuid,input->>'title',input->>'category',input->>'url');
end $$;
create function public.nc_listing_links(listing uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'category',l.category,'site',substring(l.url from '^https://([^/?#]+)')) order by l.created_at),'[]')
 from nc_private.partner_links l join public.nc_market_listings m on m.id=l.listing_id
 where l.listing_id=listing and l.status='APPROVED' and m.status='PUBLISHED' and auth.uid() is not null and nc_private.listing_read(m.id)
$$;
-- Records the visit and returns the destination. Owners' own clicks are not counted.
create function public.nc_open_link(link uuid) returns text language plpgsql security definer set search_path='' as $$
declare target text; poster uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select l.url,l.owner_id into target,poster from nc_private.partner_links l join public.nc_market_listings m on m.id=l.listing_id
 where l.id=link and l.status='APPROVED' and m.status='PUBLISHED' and nc_private.listing_read(m.id);
 if target is not null and poster<>auth.uid() then insert into nc_private.partner_clicks(link_id,user_id) values(link,auth.uid()); end if;
 return target;
end $$;

create function public.nc_credit_admin(input jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
  'referrals',coalesce((select jsonb_agg(r) from (select r.referred_id as id,a.display_name as referrer,b.display_name as referred,r.created_at,r.rewarded_at
   from nc_private.referrals r left join public.nc_profiles a on a.id=r.referrer_id left join public.nc_profiles b on b.id=r.referred_id order by r.created_at desc limit 200) r),'[]'),
  'links',coalesce((select jsonb_agg(l) from (select l.id,l.title,l.url,l.category,l.status,p.display_name as owner,m.title as listing,
    (select count(*) from nc_private.partner_clicks c where c.link_id=l.id) as clicks
   from nc_private.partner_links l join public.nc_market_listings m on m.id=l.listing_id left join public.nc_profiles p on p.id=l.owner_id
   order by l.status='PENDING' desc,l.created_at desc limit 200) l),'[]'),
  'clicks',coalesce((select jsonb_agg(c) from (select c.id,l.title,p.display_name as person,c.created_at
   from nc_private.partner_clicks c join nc_private.partner_links l on l.id=c.link_id left join public.nc_profiles p on p.id=c.user_id order by c.id desc limit 100) c),'[]'));
end $$;

revoke all on function nc_private.utc_day(),nc_private.credit_balance(uuid),nc_private.link_referral(uuid,text),nc_private.award_referral(uuid) from public,anon,authenticated;
revoke all on function public.nc_claim_referral(text),public.nc_credit_overview(),public.nc_spend_credits(text,int),public.nc_partner_link(jsonb),public.nc_listing_links(uuid),public.nc_open_link(uuid),public.nc_credit_admin(jsonb) from public,anon;
grant execute on function public.nc_claim_referral(text),public.nc_credit_overview(),public.nc_spend_credits(text,int),public.nc_partner_link(jsonb),public.nc_listing_links(uuid),public.nc_open_link(uuid),public.nc_credit_admin(jsonb) to authenticated;
revoke all on function public.nc_use_feature(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nc_use_feature(uuid,text,text) to service_role;
commit;
