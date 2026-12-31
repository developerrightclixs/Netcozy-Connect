# Supabase migrations

Apply the versioned SQL files in order using the authorized development project's SQL Editor or existing Supabase CLI migration workflow. Read SUPABASE_SETUP.md first, including its existing-state check and Auth user backfill impact. The agent has not applied these files to a hosted project.

- 202611100001_shared_core.sql: personal account core, Auth profile trigger/backfill, RLS, consent/audit history, matching rules, templates, drafts, pipeline and admin helpers.
- 202611100002_demo_directory.sql: twelve fictitious demo directory records; no fake Auth users.
- 003–005: properties, partner workflows and private property evidence; see SUPABASE_SETUP.md.
- 006–008: marketplace/recruitment workflows and event tickets; see PHASE3_SETUP.md.
- 202611120009_studio.sql: private brand/creative/review/export/usage/manual-report workflows.
- 202611120010_studio_assets.sql: private PNG/JPEG library, immutable object registration and review-invalidating attachment. See PHASE4_SETUP.md for prerequisites and hosted acceptance.
- 202612150011_prospects.sql / 202612150012_manual_contacts.sql: private prospect pool (Arbeitnow, Airtable, manual contacts) and invitation send lock.
- 202612220013_sales_prospects.sql: SALES role (limited back-office access granted/revoked only by SUPER_ADMIN), per-prospect owner, sales reps see and invite only their own manual contacts (500 per rep per 7 days), deleted reps' prospects return to the company pool, global rolling-24h invitation cap (INVITE_DAILY_CAP, default 400).
- 202612220014_manager_role.sql: MANAGER role: company-wide People onboarding (view, add, sync, invite) without Administration access; granted/revoked only by SUPER_ADMIN.
- 202612240015_credits.sql: referral links and rewards, append-only credit ledger, per-user daily limits with credit-bought extras, approved partner links with visit counts. Apply before deploying the matching app version: invitations need nc_use_feature.
- 202612240016_referral_purpose.sql: records what a referral link was for (yachts, jobs and so on). Apply after 0015.
- 202612240017_profile_types.sql: members switch SELLER, RECRUITER and ORGANIZER on or off themselves; a role removed by a super admin stays off until reassigned.
- 202612240018_login_history.sql: one row per successful sign-in (time, method, browser). Members see their own, administrators see everyone's. Sign-in still works if this is not applied yet.
- 202612240019_members_online.sql: when each member last had the app open, the administrators' member list, and audited password reset requests. The rest of the app still works if this is not applied yet.
- 202612240020_hide_samples.sql: hides the ownerless sample listings and talent profiles from 0008. Members' records are untouched.
- 202612240021_analytics.sql: read-only daily counts for the Analytics page. Members see their own, administrators can see everyone's.
- 202612240022_real_estate_listings.sql: real estate as a marketplace category with reviewed listings and in-app inquiries. Private property records stay private. Also makes the agent optional for yachts and aircraft.
- 202612240023_listing_photos.sql: up to eight private photos per listing (bucket netcozy-listing-photos). A new photo returns the listing to draft for review. Listings still load if this is not applied yet.
- 202612250024_bulk_listings.sql: creates up to 100 listing drafts from a file in one step, with the same checks as single listings.
- 202612310025_job_applications.sql: public job pages with recruiter-defined fields, applications without an account, private CV files (bucket netcozy-job-applications, 2 MB each) and applicant processing. Needs SUPABASE_SERVICE_ROLE_KEY on the server. Older jobs stay members-only until saved and approved again. Apply before deploying: saving a job needs it.
- 202701010026_super_admin_jobs.sql: super administrators can publish their own job posts without a second administrator. Every other listing still needs an independent review. Apply before deploying: the Publish now button needs it.

No production reset or destructive migration is provided. Never edit an already applied migration; introduce a new version. Future exposed tables must have appropriate grants and tested row-level security. No identity photographs or documents are collected by this phase.
