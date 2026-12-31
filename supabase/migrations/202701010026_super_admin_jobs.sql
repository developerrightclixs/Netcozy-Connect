begin;
-- A super administrator can publish their own job post without a second
-- administrator. Everything else still needs an independent review: other
-- kinds of listings, and jobs posted by anyone else. Safe to run again.
do $$ begin
 if to_regprocedure('public.nc_save_job_post(jsonb,jsonb)') is null then raise exception 'Apply 202612310025_job_applications.sql first'; end if;
end $$;
-- The table itself refuses self-reviews; now it allows them for jobs only.
alter table public.nc_market_reviews drop constraint if exists nc_market_reviews_check;
alter table public.nc_market_reviews add constraint nc_market_reviews_check check(owner_id<>reviewer_id or (snapshot->>'module') is not distinct from 'TALENT');

create or replace function public.nc_publish_own_job(job uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.nc_market_listings;
begin
 if not nc_private.is_super_admin() then raise exception 'Super admin required'; end if;
 select * into l from public.nc_market_listings where id=job for update;
 if not found or l.owner_id is distinct from auth.uid() or l.module<>'TALENT' or l.status not in ('DRAFT','PENDING_REVIEW') then raise exception 'Your own unpublished job is required'; end if;
 if not exists(select 1 from public.nc_job_forms where listing_id=l.id) then raise exception 'Save this job again before publishing it'; end if;
 perform nc_private.validate_listing(l.module,l.facts,l.price_minor);
 -- Same records as a normal review, so it stays visible who published it.
 insert into public.nc_market_reviews(listing_id,owner_id,reviewer_id,revision,decision,note,snapshot) values(l.id,l.owner_id,auth.uid(),l.revision,'PUBLISHED','Published by its owner, a super administrator.',to_jsonb(l));
 update public.nc_market_listings set status='PUBLISHED',updated_at=now() where id=l.id returning * into l;
 insert into public.nc_module_history(actor_id,listing_id,owner_id,action,entity_id,details) values(auth.uid(),l.id,l.owner_id,'publish-own-job',l.id::text,jsonb_build_object('revision',l.revision,'status',l.status));
 return to_jsonb(l);
end $$;
revoke all on function public.nc_publish_own_job(uuid) from public,anon,authenticated;
grant execute on function public.nc_publish_own_job(uuid) to authenticated;
commit;
