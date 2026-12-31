begin;
-- Job posts with a public application form, and the applications themselves.
-- A recruiter can add their own questions to each job. Anyone can apply without
-- an account; only the job's recruiter and administrators can read applications.
-- Visitors never reach the database directly: the functions for them can only be
-- called by the application server (service_role). Safe to run again.
do $$ begin
 if to_regprocedure('public.nc_import_market_listings(jsonb)') is null then raise exception 'Apply 202612250024_bulk_listings.sql first'; end if;
end $$;

-- A job is public only when it has a row here, so older posts stay members-only
-- until their recruiter saves them again and an administrator approves them.
create table if not exists public.nc_job_forms (
 listing_id uuid primary key references public.nc_market_listings(id) on delete cascade,
 fields jsonb not null default '[]' check(jsonb_typeof(fields)='array' and octet_length(fields::text)<=60000),
 updated_at timestamptz not null default now()
);
create table if not exists public.nc_job_applications (
 id uuid primary key, listing_id uuid not null references public.nc_market_listings(id),
 recruiter_id uuid not null references auth.users(id), job_title text not null, job_revision int not null,
 status text not null default 'NEW' check(status in ('NEW','REVIEWING','SHORTLISTED','INTERVIEW','OFFERED','HIRED','REJECTED')),
 full_name text not null check(length(btrim(full_name)) between 2 and 100),
 email text not null check(length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
 phone text not null check(length(phone) between 7 and 30),
 linkedin_url text not null check(length(linkedin_url)<=300 and linkedin_url ~ '^https://([a-z0-9-]+\.)?linkedin\.com/'),
 social_url text not null check(length(social_url)<=300 and social_url ~ '^https?://'),
 answers jsonb not null default '[]' check(jsonb_typeof(answers)='array' and octet_length(answers::text)<=200000),
 cv_name text not null check(length(cv_name) between 1 and 150), document_name text not null check(length(document_name) between 1 and 150),
 consented_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists nc_job_applications_recruiter on public.nc_job_applications(recruiter_id,created_at desc);
create index if not exists nc_job_applications_listing on public.nc_job_applications(listing_id,created_at desc);
create table if not exists public.nc_job_application_events (
 id bigint generated always as identity primary key,
 application_id uuid not null references public.nc_job_applications(id) on delete cascade,
 actor_id uuid not null references auth.users(id), status text, note text check(length(btrim(note)) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(), check(status is not null or note is not null)
);
create index if not exists nc_job_application_events_application on public.nc_job_application_events(application_id,id);
-- Only a keyed hash of the visitor's address is kept, for one day.
create table if not exists nc_private.job_apply_attempts (
 listing_id uuid not null, visitor text not null, created_at timestamptz not null default now()
);
create index if not exists nc_job_apply_attempts_time on nc_private.job_apply_attempts(created_at);
revoke all on nc_private.job_apply_attempts from public,anon,authenticated;

do $$ declare t text; begin
 foreach t in array array['nc_job_forms','nc_job_applications','nc_job_application_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
drop trigger if exists nc_job_application_audit on public.nc_job_applications;
create trigger nc_job_application_audit after insert or update or delete on public.nc_job_applications for each row execute function nc_private.audit_change();
drop policy if exists nc_job_forms_read on public.nc_job_forms;
create policy nc_job_forms_read on public.nc_job_forms for select to authenticated using(nc_private.listing_read(listing_id));
drop policy if exists nc_job_applications_read on public.nc_job_applications;
create policy nc_job_applications_read on public.nc_job_applications for select to authenticated using((recruiter_id=auth.uid() and nc_private.module_role(auth.uid(),'RECRUITER')) or nc_private.is_admin());
drop policy if exists nc_job_application_events_read on public.nc_job_application_events;
create policy nc_job_application_events_read on public.nc_job_application_events for select to authenticated using(exists(select 1 from public.nc_job_applications a where a.id=application_id));

-- Files: <application id>/cv and <application id>/document. No upload policy, so
-- only the application server can add them.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('netcozy-job-applications','netcozy-job-applications',false,2097152,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/png','image/jpeg']) on conflict(id) do nothing;
do $$ begin
 if exists(select 1 from storage.buckets where id='netcozy-job-applications' and (public or file_size_limit is distinct from 2097152 or allowed_mime_types is distinct from array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/png','image/jpeg'])) then raise exception 'Review existing job application bucket settings'; end if;
end $$;
drop policy if exists nc_job_file_read on storage.objects;
create policy nc_job_file_read on storage.objects for select to authenticated using(bucket_id='netcozy-job-applications' and exists(select 1 from public.nc_job_applications a where a.id::text=split_part(name,'/',1)));
drop policy if exists nc_job_file_delete on storage.objects;
create policy nc_job_file_delete on storage.objects for delete to authenticated using(bucket_id='netcozy-job-applications' and exists(select 1 from public.nc_job_applications a where a.id::text=split_part(name,'/',1)));

create or replace function nc_private.validate_job_fields(fields jsonb) returns void language plpgsql set search_path='' as $$
declare f jsonb; o jsonb;
begin
 if jsonb_typeof(fields) is distinct from 'array' then raise exception 'Invalid custom fields'; end if;
 if jsonb_array_length(fields)>15 then raise exception 'Use at most 15 custom fields'; end if;
 for f in select value from jsonb_array_elements(fields) loop
  if jsonb_typeof(f) is distinct from 'object' then raise exception 'Invalid custom field'; end if;
  if (select count(*) from jsonb_object_keys(f))<>5 or coalesce(f->>'id','') !~ '^[a-z0-9-]{1,40}$' or jsonb_typeof(f->'label') is distinct from 'string' or length(btrim(f->>'label')) not between 2 and 120
   or coalesce(f->>'type','') not in ('TEXT','LONG_TEXT','NUMBER','DATE','LINK','YES_NO','CHOICE') or jsonb_typeof(f->'required') is distinct from 'boolean' or jsonb_typeof(f->'options') is distinct from 'array' then raise exception 'Invalid custom field'; end if;
  if f->>'type'='CHOICE' then
   if jsonb_array_length(f->'options') not between 2 and 20 then raise exception 'A choice field needs 2 to 20 options'; end if;
   for o in select value from jsonb_array_elements(f->'options') loop
    if jsonb_typeof(o)<>'string' or length(btrim(o#>>'{}')) not between 1 and 80 then raise exception 'Invalid option'; end if;
   end loop;
  elsif jsonb_array_length(f->'options')<>0 then raise exception 'Only choice fields have options'; end if;
 end loop;
 if (select count(distinct value->>'id') from jsonb_array_elements(fields))<>jsonb_array_length(fields) then raise exception 'Custom fields must be unique'; end if;
end $$;
-- Saves the job and its questions together. nc_save_market_listing checks the
-- role and owner, and turns an edited job back into a draft for a new review.
create or replace function public.nc_save_job_post(listing jsonb,fields jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare saved jsonb;
begin
 if listing->>'module' is distinct from 'TALENT' then raise exception 'Job post required'; end if;
 perform nc_private.validate_job_fields(fields);
 saved:=public.nc_save_market_listing(listing);
 insert into public.nc_job_forms as j(listing_id,fields) values((saved->>'id')::uuid,nc_save_job_post.fields)
 on conflict(listing_id) do update set fields=excluded.fields,updated_at=now();
 return saved;
end $$;
-- Runs as the caller, so the read policy decides what is returned.
create or replace function public.nc_job_form_list(listings jsonb) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_object_agg(f.listing_id,f.fields),'{}'::jsonb) from public.nc_job_forms f where f.listing_id in (select x::uuid from jsonb_array_elements_text(listings) x)
$$;

-- Application server only: the open jobs, or one of them.
create or replace function public.nc_public_jobs(job uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from (
  select l.id,l.title,l.region,l.summary,l.facts,l.price_minor,l.currency,l.revision,l.updated_at,f.fields
  from public.nc_market_listings l join public.nc_job_forms f on f.listing_id=l.id
  where l.module='TALENT' and l.status='PUBLISHED' and not l.is_demo and l.owner_id is not null and nc_private.listing_owner_role(l) and (job is null or l.id=job)
  order by l.updated_at desc,l.id limit 200) x
$$;
-- Application server only. 'check' runs before any file is stored, 'submit' after.
create or replace function public.nc_job_apply(input jsonb) returns text language plpgsql security definer set search_path='' as $$
declare l public.nc_market_listings; app uuid:=(input->>'id')::uuid; seen text:=input->>'visitor';
begin
 select * into l from public.nc_market_listings where id=(input->>'listing_id')::uuid for share;
 if l.id is null or l.module<>'TALENT' or l.status<>'PUBLISHED' or l.is_demo or l.owner_id is null or not nc_private.listing_owner_role(l) or not exists(select 1 from public.nc_job_forms where listing_id=l.id) then return 'closed'; end if;
 if l.revision is distinct from (input->>'revision')::int then return 'changed'; end if;
 if input->>'action'='check' then
  if seen is null or length(seen)<>64 then raise exception 'Visitor required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nc_job_apply:'||seen,0));
  delete from nc_private.job_apply_attempts where created_at<now()-interval '1 day';
  if (select count(*) from nc_private.job_apply_attempts where visitor=seen and created_at>now()-interval '1 hour')>=20
   or (select count(*) from nc_private.job_apply_attempts where listing_id=l.id)>=500 then return 'limit'; end if;
  insert into nc_private.job_apply_attempts(listing_id,visitor) values(l.id,seen);
 elsif input->>'action'='submit' then
  if input->>'consent' is distinct from 'true' then raise exception 'Consent required'; end if;
  if (select count(*) from storage.objects where bucket_id='netcozy-job-applications' and name in (app::text||'/cv',app::text||'/document'))<>2 then raise exception 'Uploaded files required'; end if;
  insert into public.nc_job_applications(id,listing_id,recruiter_id,job_title,job_revision,full_name,email,phone,linkedin_url,social_url,answers,cv_name,document_name)
  values(app,l.id,l.owner_id,l.title,l.revision,input->>'full_name',lower(input->>'email'),input->>'phone',input->>'linkedin_url',input->>'social_url',input->'answers',input->>'cv_name',input->>'document_name');
 else raise exception 'Unsupported application step'; end if;
 return 'ok';
end $$;

-- Runs as the caller: a recruiter gets their own applicants, administrators all.
create or replace function public.nc_job_applicants(input jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare
 job uuid:=nullif(input->>'listing_id','')::uuid; wanted text:=nullif(input->>'status',''); page int:=coalesce((input->>'page')::int,0);
 term text:=lower(btrim(coalesce(input->>'search','')));
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 return (with mine as materialized (
   select a.* from public.nc_job_applications a
  ), found as materialized (
   select * from mine m where (job is null or m.listing_id=job) and (term='' or strpos(lower(m.full_name),term)>0 or strpos(m.email,term)>0)
  ), shown as (
   select * from found where wanted is null or status=wanted order by created_at desc,id limit 20 offset page*20
  )
  select jsonb_build_object(
   'total',(select count(*) from found where wanted is null or status=wanted),
   'counts',(select coalesce(jsonb_object_agg(status,n),'{}'::jsonb) from (select status,count(*) n from found group by status) c),
   'jobs',(select coalesce(jsonb_agg(jsonb_build_object('id',j.listing_id,'title',j.title,'total',j.n) order by j.title,j.listing_id),'[]'::jsonb)
     from (select listing_id,(array_agg(job_title order by created_at desc))[1] as title,count(*) n from mine group by listing_id) j),
   'rows',(select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object(
     'earlier',(select count(*) from mine e where e.listing_id=s.listing_id and e.email=s.email and e.id<>s.id and e.created_at<=s.created_at),
     'events',(select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'status',h.status,'note',h.note,'created_at',h.created_at) order by h.id),'[]'::jsonb) from public.nc_job_application_events h where h.application_id=s.id))
     order by s.created_at desc,s.id),'[]'::jsonb) from shown s)));
end $$;
create or replace function public.nc_job_applicant_action(input jsonb) returns void language plpgsql security definer set search_path='' as $$
declare a public.nc_job_applications; act text:=input->>'action'; wanted text:=input->>'status'; remark text:=nullif(btrim(coalesce(input->>'note','')),'');
begin
 select * into a from public.nc_job_applications where id=(input->>'id')::uuid for update;
 if a.id is null or auth.uid() is null or not ((a.recruiter_id=auth.uid() and nc_private.module_role(auth.uid(),'RECRUITER')) or nc_private.is_admin()) then raise exception 'Application not found'; end if;
 if act='update' then
  if wanted=a.status then wanted:=null; end if;
  if wanted is null and remark is null then raise exception 'Choose a new status or write a note'; end if;
  if wanted is not null then update public.nc_job_applications set status=wanted,updated_at=now() where id=a.id; end if;
  insert into public.nc_job_application_events(application_id,actor_id,status,note) values(a.id,auth.uid(),wanted,remark);
 elsif act='delete' then
  -- The files go first, so no document is left behind without its application.
  if exists(select 1 from storage.objects where bucket_id='netcozy-job-applications' and split_part(name,'/',1)=a.id::text) then raise exception 'Delete the files first'; end if;
  delete from public.nc_job_applications where id=a.id;
 else raise exception 'Unsupported action'; end if;
end $$;
revoke all on function nc_private.validate_job_fields(jsonb),public.nc_save_job_post(jsonb,jsonb),public.nc_job_form_list(jsonb),public.nc_public_jobs(uuid),public.nc_job_apply(jsonb),public.nc_job_applicants(jsonb),public.nc_job_applicant_action(jsonb) from public,anon,authenticated;
grant execute on function public.nc_save_job_post(jsonb,jsonb),public.nc_job_form_list(jsonb),public.nc_job_applicants(jsonb),public.nc_job_applicant_action(jsonb) to authenticated;
grant execute on function public.nc_public_jobs(uuid),public.nc_job_apply(jsonb) to service_role;

-- Analytics: unchanged from 0021, except that these applications count as responses.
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
   union all select listing_id,created_at from public.nc_job_applications where whole or recruiter_id=me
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
commit;
