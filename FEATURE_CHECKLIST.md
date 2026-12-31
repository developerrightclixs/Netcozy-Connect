# Netcozy Connect feature checklist

## Phase 0 foundation

- [x] Audit instructions, repository and toolchain; preserve the phase approval boundary.
- [x] Maintain implementation plan and feature checklist.
- [x] Next.js/React/TypeScript scaffold and responsive navy/teal interface.
- [x] Supabase environment validation and read-only API check; user verified real API reachability.
- [x] Coding, test and security conventions; .env ignored and secrets not printed.
- [x] Dependency installation recovered from a local cache; portable lockfile generated.
- [x] Lint, TypeScript, build and initial infrastructure tests have passed.
- [x] Phase 4 registry audit completed; production audit and full install audit reported zero vulnerabilities after the scoped minimatch tooling fix.

## Phase 1 shared core - APPROVED

- [x] Supabase email/password signup, email link/code confirmation, resend, sign-in/out and server-side refresh.
- [x] HTTP-only session cookies, provider user validation, same-origin mutations and server input validation.
- [x] Server-controlled multiple roles; super-admin-only ordinary role assignment, operator-managed super-admin bootstrap.
- [x] Additive shared-core migrations, Auth profile/member trigger/backfill and RLS on every application table.
- [x] Guided industry/intent onboarding with atomic profile/first-goal/consent save.
- [x] Typed demo identity adapter storing outcomes/references only; no ID-photo collection or real-verification claims.
- [x] Editable private profiles; add/edit/pause/reactivate multiple goal profiles.
- [x] Immutable consent evidence and withdrawal, contact/channel preferences and activity history.
- [x] Explainable deterministic matching with configurable weights and twelve fictitious database seed records.
- [x] Goal/industry/intent eligibility, region/skills/availability ranking, filters, saved searches and saved/dismissed feedback.
- [x] Recompute matches on workspace reads; exclude dismissed matches and closed pipeline outcomes.
- [x] Approved immutable template versions with preview/history and personalized outreach drafts.
- [x] Explicit draft review, edit invalidation, reviewed-message copying and no automatic send routes.
- [x] Personal/B2B/recruitment pipeline board and card-table views, stages and notes.
- [x] Server/database gates for consent, ownership and reviewed drafts before advanced stages.
- [x] Admin profile/role overview, demo verification review, templates, matching rules, provider status and audit CSV.
- [x] Privacy export/deletion requests and admin status queue; no claim of automatic request fulfillment.
- [x] Loading, error and empty states, semantic forms, keyboard focus and mobile layout.
- [x] Scoring/consent tests plus PostgreSQL migration/RLS tests: 27 tests passed on the final revision.
- [x] Browser workflow through actual UI/server routes and PostgreSQL, with simulated Supabase Auth: passed on the final revision.
- [x] Document concrete development migration, Auth configuration and administrator setup in SUPABASE_SETUP.md.
- [x] Clean lockfile install in a fresh directory and final format/lint/typecheck/test/build/browser verification all passed.
- [ ] Apply reviewed migrations to the authorized development Supabase project and verify hosted RLS.
- [ ] Verify actual email delivery/confirmation and real-user end-to-end acceptance in the hosted development project.

Phase 1 implementation is prepared and locally exercised; it is not declared fully complete while hosted acceptance remains pending. The publishable key does not authorize schema creation or administrator bootstrap. Real identity/LinkedIn integrations and external sends are explicitly unavailable.

## Phase 2 - APPROVED / implemented; hosted acceptance pending

- [x] Three additive property/workflow/private evidence migrations; ownership and independent review checks in SQL.
- [x] Forty-record fictitious CSV; preview, bounded transactional import, request-key idempotency, deduplication and import history.
- [x] Property create/edit, server-side address search, pagination, detail and honest unverified/demo claim labels.
- [x] Private PDF/PNG/JPEG evidence upload, size/type/signature validation, registered SHA-256, session-scoped Storage policies and 60-second signed downloads; scanning explicitly unavailable.
- [x] Evidence-backed claim requests and independent ADMIN/SUPER_ADMIN review; property changes invalidate relevant claims and unsent forms.
- [x] Owner contacts, immutable permission history/withdrawal and manual-only outreach logs with current permission gates.
- [x] Developer preference create/edit, deterministic explained matching and matching-consent enforcement.
- [x] Immutable approved partner template versions, mapped prefill, editable drafts, independent version-bound review and stale approval rejection.
- [x] Immutable idempotent DEMO delivery receipts; licensed feed and live delivery adapters remain BLOCKED.
- [x] Direct PostgreSQL/RLS negative tests plus Phase 2 HTTP/browser workflow; preserve the Phase 1 regression suite.
- [x] Apply supplied HTML design system to app shell, dashboard, property gallery, controls, landing/auth surfaces; retain selected Syne/Figtree typography.
- [ ] Apply reviewed 003–005 migrations/private bucket policies to an authorized development project.
- [ ] Exercise actual hosted Auth/email, Storage, two-user RLS and independent approval workflow.
- [x] Final local checks: 53/53 automated tests; lint, TypeScript, formatting and production build passed. Phase 1 and expanded Phase 2 browser regressions passed.

## Phase 3 - APPROVED / implemented and locally verified; hosted acceptance pending

- [x] Additive 006-008 migrations, explicit roles, RLS and immutable workflow/review history.
- [x] Talent/tester/commission profiles, append-only publication opt-in/withdrawal, current matching consent and deterministic explained matches.
- [x] Recruitment opportunities, independent publication review, private applications, shortlist/decline/withdraw states and revision checks.
- [x] Yacht/aviation listings, opted-in AGENT assignment/acceptance for each revision and private owner/agent inquiries.
- [x] Vehicle dealer/broker listings with SELLER/AGENT roles, browsing, filters and private structured inquiries.
- [x] ORGANIZER events, registration deadlines, locked capacity, idempotent order snapshots, free/DEMO checkout and private ticket references.
- [x] Cancellation releases capacity; check-in is organizer controlled, single-use and bounded by event time for real events.
- [x] Live paid checkout explicitly BLOCKED; no card collection, live payment/webhook or automatic external messages.
- [x] Authenticated demo catalog without fake Auth accounts, contacts, identity/inventory verification claims or actual admission.
- [x] Domain-specific input validation, navy/teal responsive UI, role/review queues and domain navigation.
- [x] Final local verification: 66/66 automated tests, all three browser regressions, lint, TypeScript, formatting, production build and desktop/mobile visual checks passed.
- [ ] Apply 006, then 007, then 008 to an authorized development project; do not rerun 001-005.
- [ ] Verify hosted roles/RLS, concurrent capacity/replay, agent deactivation, consent withdrawal and actual Auth/email.
- [ ] Real payment provider setup and verified webhook/settlement/refund integration remain external; live checkout is not claimed implemented.

## Phase 4 - APPROVED 2026-11-12 / manual-demo Studio locally verified; live providers and hosted acceptance pending

- [x] Private business/brand profiles, manual audience briefs and authorized-information acknowledgement.
- [x] Explicit DEMO template caption/storyboard preparation; no fabricated AI calls or rendered media.
- [x] Editable creative library, local-time planning calendar and revision-bound independent admin review.
- [x] SQL-enforced approval invalidation on brand/content/image changes; idempotent immutable reviewed export packages.
- [x] Private PNG/JPEG library, rights notes, bounded signature-checked upload, owner/admin access and short-lived signed links; scanning/video upload unavailable.
- [x] Immutable owner-reported aggregate snapshots, provenance, bounded usage panels and no invented provider rates/billing.
- [x] Typed BLOCKED AI/media/publishing/analytics status and safe manual export fallback.
- [x] Public liveness-only endpoint, admin table-read readiness, baseline CSP/HSTS and production operations runbook.
- [x] 76 automated tests, Phase 4 browser workflow and Phase 1/2/3 browser regressions passed. Lint, TypeScript, formatting, production build, auth deployment regression and desktop/mobile visual checks passed. Production audit and full dependency install audit: zero vulnerabilities after scoped tooling fix.
- [ ] Apply reviewed migrations 009/010 after existing 001–008 in the authorized hosted project.
- [ ] Hosted three-account Auth/Storage/RLS/review/export acceptance, expiry and concurrency verification.
- [ ] Authorized live marketing/provider integrations.
- [ ] Live AI image/video/text generation, verified analytics and approved commercial plans/billing.
- [ ] Full production security review/CSP, distributed abuse controls, external monitoring, deployment and actual backup/restoration drill.

### Phase 1 authentication deployment correction

- [x] Distinguish server configuration failures from field-validation and provider errors.
- [x] Add safe field-specific errors, strict request validation and redacted event diagnostics.
- [x] Regression suite: 31 tests passed, production build/TypeScript passed, missing-environment compiled-app check passed.
- [ ] Confirm the deployed issue after redeploying the updated code and configuring the actual Vercel environment.

### Phase 1 rate-limit handling

- [x] Distinguish email-send quota failures from general request throttling without exposing provider payloads.
- [x] Preserve valid Retry-After values, prevent duplicate submits, show cooldowns and perform no automatic retry.
- [x] Keep code verification available during an email-only cooldown.
- [x] 36 automated tests and build/TypeScript/lint/format checks passed.
- [ ] Verify the actual hosted provider error code/settings; no provider quota was changed by the agent.

### Email verification codes - 2026-11-11

- [x] Code-first signup confirmation, prefilled email, OTP autofill, incorrect-code feedback, resend and preserved cooldowns.
- [x] Supabase email OTP verification with HTTP-only cookies; code-only email template prepared in supabase/templates/confirmation.html.
- [x] 53 tests, lint, formatting, build/TypeScript and both browser regressions passed.
- [ ] Save the code-only Confirm signup template in Supabase, deploy updated source, and verify actual emailed code delivery/entry.

### Forgot password and login history - 2026-12-24

- [x] Emailed reset code, new password, other devices signed out, same answer for unknown emails.
- [x] Login history: own sign-ins under Privacy & settings, everyone's under Administration.
- [ ] Save `supabase/templates/recovery.html` as the Reset password template, apply 202612240018 and test one real reset email.

### Admin password reset and who's online - 2026-12-24

- [x] Administrators see who is online, when members were last seen, and can search by name or email.
- [x] Administrators can email a member a reset code; they never see or set the password, and each request is in the audit log.
- [ ] Apply 202612240019 to the hosted project and send one real reset from Administration.

### Sample listings hidden - 2026-12-24

- [x] Sample marketplace, job, event and talent records hidden; new listings and talent profiles are real unless marked as an example.
- [ ] Apply 202612240020 to the hosted project.

### Analytics - 2026-12-24

- [x] Analytics page: members see their own listing responses, partner link visits and referrals; administrators also see the whole platform.
- [ ] Apply 202612240021 to the hosted project.

### Real estate listings - 2026-12-24

- [x] Members list property for sale or rent in the Marketplace, an administrator reviews it, and other members send in-app inquiries. Private property records are unchanged.
- [x] Yacht and aircraft sellers no longer need an agent; a chosen agent must still accept.
- [ ] Apply 202612240022 to the hosted project before deploying.

### Listing photos - 2026-12-24

- [x] Up to eight photos per marketplace or event listing, resized in the browser, shown on cards, details and the admin review. New photos need a new review. Photos can be chosen while creating the listing.
- [ ] Apply 202612240023 to the hosted project and check one real upload.

### Bulk listings - 2026-12-25

- [x] Sellers add up to 100 yacht, aircraft, vehicle or real estate drafts from a CSV file, with every row checked first. Development and preview labels removed.
- [ ] Apply 202612250024 to the hosted project before deploying.

### Job applications - 2026-12-31

- [x] Public job pages (/jobs) where anyone applies without an account: full name, email, telephone, LinkedIn, social profile, CV and additional document are mandatory, 2 MB per file.
- [x] Recruiters add up to 15 custom fields per job; an administrator reviews the job and its fields before it is public.
- [x] Applicants tab for recruiters (own jobs) and administrators (all): stages, private notes, search, file downloads and permanent deletion.
- [ ] Apply 202612310025 to the hosted project before deploying, and check one real application.
- [ ] Malware scanning of uploaded files and email notifications.

### Super admins publish their own jobs - 2027-01-01

- [x] A super administrator can publish their own job without a second administrator. Other listings, and other people's jobs, still need an independent review. Pending listings say who must approve them.
- [ ] Apply 202701010026 to the hosted project before deploying.

### Invite many people - 2027-01-01

- [x] People onboarding accepts up to 100 comma-separated addresses, with or without names. Wrong and repeated addresses are shown first, each person gets a separate email, and sending stops at the daily limits with the rest kept for later.
- [ ] Send one real batch from the live site.

## Clinical studies demo

- [x] Public ClinicalTrials.gov search with study titles, registry statuses and source links.
- [x] Available to signed-in workspace users without a paid API subscription.

## Credits, referrals and partner links - 2026-12-24

- [x] Referral links, one reward per confirmed and onboarded member, credit balance and history.
- [x] Per-user daily invitation limit with credit-bought extras; admin-set rewards and limits.
- [x] Partner links on published listings with admin approval and visit counts.
- [ ] Apply migration 202612240015 to the hosted project, then deploy.
- [ ] Chatbot allowance, hiring with credits and payouts.
