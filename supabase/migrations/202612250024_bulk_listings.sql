begin;
-- Creates up to 100 listing drafts in one step: either all are saved or none.
-- Every listing goes through nc_save_market_listing, so the same role checks,
-- rules and review apply. Rows the member already saved earlier are skipped,
-- which makes sending the same file twice harmless. Safe to run again.
create or replace function public.nc_import_market_listings(listings jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); item jsonb; made int:=0; skipped int:=0;
begin
 if me is null then raise exception 'Authentication required'; end if;
 if jsonb_typeof(listings) is distinct from 'array' or jsonb_array_length(listings) not between 1 and 100 then raise exception 'Import 1 to 100 listings'; end if;
 perform pg_advisory_xact_lock(hashtextextended('nc_import_market_listings:'||me::text,0));
 for item in select value from jsonb_array_elements(listings) loop
  if item->>'module' is null or item->>'module' not in ('YACHT','AVIATION','VEHICLE','PROPERTY') or item->>'id' is not null then raise exception 'Only new marketplace listings can be imported'; end if;
  -- Rows made by this same import have created_at=now(), so a file may contain identical items.
  if exists(select 1 from public.nc_market_listings l where l.owner_id=me and l.created_at<now() and l.status<>'ARCHIVED' and l.module=item->>'module' and l.title=item->>'title' and l.region=item->>'region' and l.summary=item->>'summary' and l.facts=item->'facts' and l.price_minor is not distinct from (item->>'price_minor')::bigint and l.currency=item->>'currency') then
   skipped:=skipped+1;
  else
   perform public.nc_save_market_listing(item);
   made:=made+1;
  end if;
 end loop;
 return jsonb_build_object('created',made,'skipped',skipped);
end $$;
revoke all on function public.nc_import_market_listings(jsonb) from public,anon;
grant execute on function public.nc_import_market_listings(jsonb) to authenticated;
commit;
