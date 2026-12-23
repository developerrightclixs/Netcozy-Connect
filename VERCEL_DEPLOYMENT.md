# Vercel deployment - Phase 1

The Next.js app can use Vercel's framework defaults; no custom vercel.json or static export is required. The preview includes approved Phases 1-3. Phase 4 is outside scope. No deployment has been performed by the agent.

## Project settings

- Framework: Next.js.
- Root directory: the directory containing package.json (repository root for this project).
- Node.js: 24.x, matching package.json.
- Install: npm ci.
- Build: npm run build.
- Output directory: leave the Next.js default.
- Deploy the source and package-lock.json; do not upload .env, node_modules, .next or .npm-cache. .vercelignore explicitly excludes local artifacts for CLI deployments. Git deployments also rely on .gitignore.

## Vercel environment variables

Add these under Project Settings > Environment Variables for the deployment environment you are using:

| Name | Value |
| --- | --- |
| SUPABASE_URL | Your Supabase project URL, identical to the working local value |
| SUPABASE_PUBLISHABLE_KEY | Your sb_publishable_ key, identical to the working local value |
| APP_BASE_URL | Exact live HTTPS browser origin, such as https://netcozy-connect.vercel.app |

Use the actual assigned project domain or custom domain, not the sample value. Do not include a path. APP_BASE_URL controls server origin validation, so localhost or a different Vercel domain will cause POST requests to fail. Vercel does not obtain your ignored local .env from Git. Redeploy after changing environment variables.

A Preview deployment is a different origin. Configure APP_BASE_URL for that Preview origin separately, or leave it unset for that environment to use the request origin. Signup uses emailed verification codes entered in the app. Use a separate Supabase development project for isolated preview Auth testing.

## Supabase configuration

Follow SUPABASE_SETUP.md to review/apply the eight ordered migrations, skipping any already applied. Phase 2 requires 003-005 and private evidence bucket/policies; Phase 3 requires 006-008. Vercel deployment does not apply them automatically. Never rerun or reset an existing schema blindly. Follow PHASE3_SETUP.md to test domain roles, reviews and ticketing. Real paid checkout remains blocked and requires no payment secrets for the delivered free/demo flows.

Under Supabase Authentication URL Configuration, set Site URL to the exact live HTTPS origin. Keep email confirmation enabled. Replace the Confirm signup email body with `supabase/templates/confirmation.html`, containing:

```html
<h2>Verify your Netcozy Connect email</h2>
<p>Enter this verification code in Netcozy Connect:</p>
<p style="font-size: 32px; font-weight: bold; letter-spacing: 6px;">{{ .Token }}</p>
<p>If you did not create an account, you can ignore this email. Do not share this code.</p>
```

Remove email confirmation-link buttons/URLs from this template. Suggested subject: `Your Netcozy Connect verification code`. This dashboard template change is required independently of deploying the app. No SQL migration is needed. Keep only necessary trusted URLs in the redirect allowlist; code entry does not require a redirect from email.

## After deployment

Open the canonical HTTPS domain and verify signup, the actual emailed code, code verification, login, onboarding and match discovery. Test consent withdrawal and two-account data isolation. Follow SUPABASE_SETUP.md to bootstrap the intended admin account if needed. Check Vercel build/function logs when a step fails, without copying codes or session tokens into chat.

The app still displays Phase 1/demo notices and disables indexing through its development metadata. Hosted acceptance, real identity verification and external sending are not claimed complete by publishing a URL.

References: https://vercel.com/docs/environment-variables, https://vercel.com/docs/functions/runtimes/node-js/node-js-versions, https://supabase.com/docs/guides/auth/redirect-urls.

## Authentication troubleshooting

Phase 4 now adds `/li3k-studio`, private media and operational endpoints. Follow [PHASE4_SETUP.md](PHASE4_SETUP.md): migrations 009/010 require 001–008, no live provider is enabled by deploying source, `/api/health` is liveness only, and `/api/operations` requires an administrator. Keep private bucket setup, hosted acceptance, backup/restore and monitoring evidence separate from deployment success.

The earlier message "Check your email, password and input fields." also masked server configuration failures. The updated handler distinguishes AUTH_CONFIGURATION (HTTP 503), AUTH_INPUT (HTTP 400), provider errors and unexpected server errors. Input messages never echo submitted credentials. Server diagnostics record only an event code and error class.

If authentication fails after deploying, verify SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and APP_BASE_URL in the environment actually used by the deployment. This application expects those exact names, without a NEXT_PUBLIC_ prefix. Use the new sb_publishable_ key. APP_BASE_URL must match the live browser origin. Save changes and redeploy the updated source. The local ignored .env is not a substitute for Vercel environment variables.

Regression checks: npm test covers safe error classification, and npm run test:auth-deployment starts the compiled app with empty provider environment and expects AUTH_CONFIGURATION/503. It does not connect to a live provider.

## Authentication rate limits

Supabase HTTP 429 is a provider limit. The app now distinguishes AUTH_EMAIL_RATE_LIMITED from AUTH_RATE_LIMITED and preserves a valid Retry-After value where supplied. It does not disable email verification or raise/bypass provider limits.

For signup/resend failures, inspect Supabase Auth logs for over_email_send_rate_limit. Supabase documents a small built-in email sending quota (currently 2 emails/hour); configure custom SMTP in the project's Auth email settings for your live site's confirmation emails, then review the project's configured email rate limit. An SMTP provider and verified sending-domain configuration are external account dependencies, not changes to .env in this application. Follow Supabase's SMTP setup documentation. Do not share SMTP credentials in chat.

For over_request_rate_limit, stop repeated attempts and follow Retry-After if supplied. The frontend never retries automatically. Its default 60-second pause when no provider retry time is supplied is a click-prevention interval, not a promise that an hourly quota has reset. Existing confirmation links/codes may still work when only email sending is limited.

References: https://supabase.com/docs/guides/auth/rate-limits and https://supabase.com/docs/guides/auth/auth-smtp.

## Optional free integrations

- **Signup email from Netcozy**. Configure custom SMTP in Supabase Auth with mail.privateemail.com, port 465, a full netcozyconnect.com address as both username and sender, and that mailbox's password. Keep the code-only confirmation template above.
- **LinkedIn sign-in**. Request the Sign In with LinkedIn using OpenID Connect product for your LinkedIn app. Register the Supabase provider callback shown in the Supabase dashboard with LinkedIn. Add the LinkedIn client credentials to Supabase Auth's LinkedIn (OIDC) provider and add the exact app URL `https://<app-host>/auth/linkedin` to the Supabase redirect allowlist. Set `LINKEDIN_SIGN_IN_ENABLED=true` in the app environment and verify sign-in on the deployed origin. Supabase handles account linking and supplies a confirmed email to the app. [Supabase LinkedIn setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-linkedin)
- **Pexels in LI3K Studio**. Set the server-only `PEXELS_API_KEY` and use Media library to search photos and videos. Photo import uses the existing private image bucket and preserves the source and photographer in the rights note. Video results open the original Pexels page. [Pexels API key availability](https://help.pexels.com/hc/en-us/articles/900004904026-How-do-I-get-an-API-key)

## People onboarding

Apply Supabase migration 202612150011_prospects.sql after the existing migrations. Set SUPABASE_SERVICE_ROLE_KEY to the server-only service role JWT for this project. Never expose it in client variables. Set a random CRON_SECRET of at least 32 bytes in Vercel. The daily production cron runs at 06:00 UTC and only imports data. Admins can also open Pipeline > People onboarding > Sync sources.

Arbeitnow supplies public job openings without a key. The importer keeps one sample opening per normalized employer name and estimates industry from the title and company. It reads up to 500 listings per run. Names may overlap and links may expire. Employer records never receive email.

Apply supabase/migrations/202612150012_manual_contacts.sql after the prospects migration. Admins can use People onboarding > View prospects > Add contact for people who requested an invitation. Confirm permission again before sending. Remove withdrawn manual contacts from nc_private.prospects.

Optionally connect a dedicated Airtable table using AIRTABLE_BASE_ID, AIRTABLE_TABLE_ID and a read-only AIRTABLE_TOKEN scoped to that base with data.records:read. Use an Airtable form or an existing authorized intake workflow. Create these exact fields:

- Name, Email and Industry are required text values.
- Role is one of Employer, Recruiter or Job seeker.
- Invite is a checkbox for an explicit request to receive a Netcozy Connect signup invitation. Leave it unchecked by default.

Only the first 500 checked rows are read per sync. The pilot stores up to 500 contacts per source and 500 separate employer records in total. Sync is additive. Removing a row or clearing Invite blocks a future send during the live permission check but does not erase the stored copy. Handle deletion requests in nc_private.prospects as well as the source.

Set APP_BASE_URL to the production HTTPS origin, INVITE_FROM to the full netcozyconnect.com (or netcozy.com) address and INVITE_PASSWORD to that mailbox's password in the private Next.js environment. Supabase Auth does not expose its SMTP password to the app. Restart the server after editing .env. Invitations go through the mailbox's own host over TLS on port 465; other sender domains are refused. Keep INVITE_DAILY_CAP within the mailbox plan's sending limit. Admins confirm each email individually. Sent means accepted by the mail server. Check provider logs for delivery. Investigate sending or review records before any manual recovery. Never reset a send lock unless non-delivery is established. Registration and onboarding status are matched by confirmed account email each time the admin refreshes. No account is created by import.
