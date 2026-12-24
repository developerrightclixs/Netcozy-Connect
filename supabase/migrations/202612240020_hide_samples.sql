begin;
-- Hides the fictitious sample listings and talent profiles added by 0008.
-- Only those have no owner, so nothing a member created changes. The records
-- stay, because demo orders and tickets may refer to them. Safe to run again.
update public.nc_market_listings set status='ARCHIVED',updated_at=now()
 where owner_id is null and is_demo and status<>'ARCHIVED';
update public.nc_talent_candidates set discoverable=false,updated_at=now()
 where owner_id is null and is_demo and discoverable;
commit;
