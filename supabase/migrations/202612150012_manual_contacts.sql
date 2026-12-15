begin;
alter table nc_private.prospects
 drop constraint prospects_source_check,
 drop constraint prospects_check,
 add constraint prospects_source_check check (source in ('Arbeitnow','Airtable','Manual')),
 add constraint prospects_contact_check check (
   (source='Arbeitnow' and email is null) or
   (source='Airtable' and email is not null) or
   (source='Manual' and email is not null and external_id=email)
 );
commit;
