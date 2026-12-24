begin;
-- Photos on marketplace and event listings. Files are private: only people who
-- can see the listing can open them. A new photo sends the listing back to
-- draft, so nothing is shown publicly before an administrator has seen it.
-- Safe to run again.
create table if not exists public.nc_market_photos (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.nc_market_listings(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 object_key text not null unique, byte_size int not null check(byte_size between 1 and 2097152),
 status text not null default 'PENDING' check(status in ('PENDING','READY')),
 position int not null default 0, created_at timestamptz not null default now()
);
create index if not exists nc_market_photos_listing on public.nc_market_photos(listing_id,position);
alter table public.nc_market_photos enable row level security;
revoke all on public.nc_market_photos from public,anon,authenticated;
grant select on public.nc_market_photos to authenticated;
drop policy if exists nc_market_photos_read on public.nc_market_photos;
create policy nc_market_photos_read on public.nc_market_photos for select to authenticated using(owner_id=auth.uid() or (status='READY' and nc_private.listing_read(listing_id)));
drop trigger if exists nc_market_photo_audit on public.nc_market_photos;
create trigger nc_market_photo_audit after insert or update or delete on public.nc_market_photos for each row execute function nc_private.audit_change();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('netcozy-listing-photos','netcozy-listing-photos',false,2097152,array['image/jpeg']) on conflict(id) do nothing;
do $$ begin
 if exists(select 1 from storage.buckets where id='netcozy-listing-photos' and (public or file_size_limit is distinct from 2097152 or allowed_mime_types is distinct from array['image/jpeg'])) then raise exception 'Review existing listing photo bucket settings'; end if;
end $$;
drop policy if exists nc_listing_photo_upload on storage.objects;
create policy nc_listing_photo_upload on storage.objects for insert to authenticated with check(bucket_id='netcozy-listing-photos' and exists(select 1 from public.nc_market_photos p where p.object_key=name and p.owner_id=auth.uid() and p.status='PENDING'));
drop policy if exists nc_listing_photo_read on storage.objects;
create policy nc_listing_photo_read on storage.objects for select to authenticated using(bucket_id='netcozy-listing-photos' and (split_part(name,'/',1)=auth.uid()::text or exists(select 1 from public.nc_market_photos p where p.object_key=name and p.status='READY')));
-- A file can only be deleted once its record is gone, so it cannot be swapped.
drop policy if exists nc_listing_photo_delete on storage.objects;
create policy nc_listing_photo_delete on storage.objects for delete to authenticated using(bucket_id='netcozy-listing-photos' and split_part(name,'/',1)=auth.uid()::text and not exists(select 1 from public.nc_market_photos p where p.object_key=name));

create or replace function public.nc_market_photo(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); act text:=input->>'action'; l public.nc_market_listings; p public.nc_market_photos; new_id uuid:=gen_random_uuid();
begin
 if me is null then raise exception 'Authentication required'; end if;
 if act='register' then
  select * into l from public.nc_market_listings where id=(input->>'listing_id')::uuid and owner_id=me for update;
 else
  select * into p from public.nc_market_photos where id=(input->>'id')::uuid and owner_id=me;
  if not found then raise exception 'Owned photo required'; end if;
  select * into l from public.nc_market_listings where id=p.listing_id and owner_id=me for update;
 end if;
 if l.id is null then raise exception 'Listing ownership required'; end if;
 if act in ('register','complete') then
  if l.status='ARCHIVED' or l.module='TALENT' then raise exception 'This listing cannot have photos'; end if;
  if l.module='EVENT' and exists(select 1 from public.nc_event_orders where listing_id=l.id and status='CONFIRMED') then raise exception 'Cancel active event orders before adding photos'; end if;
  -- Unfinished uploads hold a place for ten minutes only.
  if (select count(*) from public.nc_market_photos where listing_id=l.id and id is distinct from p.id and (status='READY' or created_at>now()-interval '10 minutes'))>=8 then raise exception 'Photo limit reached'; end if;
 end if;
 if act='register' then
  insert into public.nc_market_photos(id,listing_id,owner_id,object_key,byte_size)
  values(new_id,l.id,me,me::text||'/'||new_id::text||'.jpg',(input->>'byte_size')::int) returning * into p;
 elsif act='complete' then
  if p.status<>'PENDING' or not exists(select 1 from storage.objects where bucket_id='netcozy-listing-photos' and name=p.object_key and metadata->>'mimetype'='image/jpeg' and (metadata->>'size')::bigint=p.byte_size) then raise exception 'Matching uploaded photo required'; end if;
  update public.nc_market_photos set status='READY',position=(select coalesce(max(position),0)+1 from public.nc_market_photos where listing_id=l.id and status='READY') where id=p.id returning * into p;
  update public.nc_market_listings set revision=revision+1,status='DRAFT',agent_accepted_revision=null,updated_at=now()
   where id=l.id and (status<>'DRAFT' or agent_accepted_revision is not null);
 elsif act='cover' then
  update public.nc_market_photos set position=(select min(position)-1 from public.nc_market_photos where listing_id=l.id and status='READY') where id=p.id and status='READY' returning * into p;
 elsif act='remove' then
  delete from public.nc_market_photos where id=p.id;
 else raise exception 'Unsupported photo action'; end if;
 return to_jsonb(p);
end $$;
-- Runs as the caller, so the read policy above decides what is returned.
create or replace function public.nc_market_photo_list(listings jsonb) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'listing_id',p.listing_id,'object_key',p.object_key) order by p.listing_id,p.position,p.created_at),'[]'::jsonb)
 from public.nc_market_photos p where p.status='READY' and p.listing_id in (select x::uuid from jsonb_array_elements_text(listings) x)
$$;
revoke all on function public.nc_market_photo(jsonb),public.nc_market_photo_list(jsonb) from public,anon;
grant execute on function public.nc_market_photo(jsonb),public.nc_market_photo_list(jsonb) to authenticated;
commit;
