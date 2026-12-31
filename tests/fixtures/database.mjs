import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
export const phase2Migrations = [
  "202611100001_shared_core.sql",
  "202611100002_demo_directory.sql",
  "202611100003_real_estate.sql",
  "202611100004_property_workflows.sql",
  "202611100005_property_evidence.sql",
];
export const phase3Migrations = [
  ...phase2Migrations,
  "202611110006_marketplace.sql",
  "202611110007_module_workflows.sql",
  "202611110008_event_ticketing.sql",
];
export async function database() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,owner_id text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to authenticated,service_role;grant select,insert,delete on storage.objects to authenticated,service_role;`);
    for (const file of [
      ...phase3Migrations,
      "202611120009_studio.sql",
      "202611120010_studio_assets.sql",
      "202612150011_prospects.sql",
      "202612150012_manual_contacts.sql",
      "202612220013_sales_prospects.sql",
      "202612220014_manager_role.sql",
      "202612240015_credits.sql",
      "202612240016_referral_purpose.sql",
      "202612240017_profile_types.sql",
      "202612240018_login_history.sql",
      "202612240019_members_online.sql",
      "202612240020_hide_samples.sql",
      "202612240021_analytics.sql",
      "202612240022_real_estate_listings.sql",
      "202612240023_listing_photos.sql",
      "202612250024_bulk_listings.sql",
      "202612310025_job_applications.sql",
      "202701010026_super_admin_jobs.sql",
    ])
      await db.exec(
        (
          await fs.readFile(
            new URL("../../supabase/migrations/" + file, import.meta.url),
            "utf8",
          )
        ).replace(/^\uFEFF/, ""),
      );
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
