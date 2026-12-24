import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3108",
  db = await fixture(4882);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3108",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4882",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
    },
    stdio: "ignore",
  },
);
const shots = process.env.SCREENSHOT_DIR;
let browser;
async function member(name, email) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  for (const [action, data] of [
    ["signup", { email, name, password: "AnalyticsFixture123!" }],
    ["verify", { email, token: "123456" }],
  ])
    assert.equal(
      await page.evaluate(
        async (body) =>
          (
            await fetch("/api/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            })
          ).status,
        { action, data },
      ),
      200,
    );
  return page;
}
const status = (page, query) =>
  page.evaluate(async (q) => (await fetch("/api/analytics" + q)).status, query);
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const owner = await member("Olive Owner", "olive@analytics.test");
  const admin = await member("Ada Admin", "ada@analytics.test");
  await db.promote("ada@analytics.test");
  // Before anything happens, the page explains itself instead of looking broken.
  await owner.goto(base + "/dashboard");
  await owner.getByRole("link", { name: "Analytics" }).click();
  await owner.getByText("Nothing in this period yet.").nth(2).waitFor();
  await owner.getByText("No listings yet.").waitFor();
  assert.equal(await owner.getByText("Whole platform").count(), 0);
  // Sixty days of activity, all made up for this test.
  await db.db.exec("reset role");
  await db.db.exec(`
   insert into nc_market_listings(id,owner_id,module,title,region,summary,facts,status)
    select gen_random_uuid(),id,'YACHT','Test yacht','Florida','A yacht for the test.','{}','PUBLISHED' from auth.users where email='olive@analytics.test';
   insert into nc_private.partner_links(owner_id,listing_id,title,category,url,status) select owner_id,id,'Tickets','TICKETS','https://example.org/','APPROVED' from nc_market_listings where title='Test yacht';
   insert into nc_private.partner_clicks(link_id,created_at) select l.id,now()-make_interval(days=>d) from nc_private.partner_links l,generate_series(0,59) d,generate_series(1,1+(d*7)%12);
   insert into nc_private.login_events(session_id,user_id,method,device,created_at) select gen_random_uuid(),u.id,'PASSWORD','',now()-make_interval(days=>d) from auth.users u,generate_series(1,59) d where (d*5)%7>1;`);
  await owner.reload();
  const visits = owner.getByLabel("Partner link visits", { exact: true });
  const daily = Array.from({ length: 60 }, (_, d) => 1 + ((d * 7) % 12));
  const sum = (from, to) =>
    daily
      .slice(from, to)
      .reduce((a, b) => a + b, 0)
      .toLocaleString("en");
  await visits.getByText(sum(0, 30), { exact: true }).waitFor();
  await visits.getByText(sum(30, 60) + " in the 30 days before").waitFor();
  await owner.getByRole("cell", { name: "Test yacht" }).waitFor();
  // Hovering a day shows its number; the same numbers are in a table.
  await visits.locator(".daily-slot").last().hover();
  assert.match(
    await visits.locator(".daily-tip").innerText(),
    /^1 [A-Z][a-z]+/,
  );
  await visits.getByText("Show daily numbers").click();
  assert.equal(await visits.getByRole("row").count(), 31);
  if (shots)
    await owner.screenshot({
      path: shots + "/analytics-member.png",
      fullPage: true,
    });
  await owner.getByRole("button", { name: "7 days" }).click();
  await visits.getByText(sum(0, 7), { exact: true }).waitFor();
  assert.equal(await visits.locator(".daily-slot").count(), 7);
  assert.equal(await status(owner, "?days=30&everyone"), 403);
  assert.equal(await status(owner, "?days=5"), 400);
  assert.equal((await fetch(base + "/api/analytics")).status, 401);
  // Administrators start on the whole platform and can switch to their own.
  await admin.goto(base + "/analytics");
  await admin.getByLabel("Sign-ins", { exact: true }).waitFor();
  await admin.getByRole("cell", { name: "Test yacht" }).waitFor();
  await admin.getByRole("cell", { name: "Olive Owner" }).waitFor();
  if (shots)
    await admin.screenshot({
      path: shots + "/analytics-admin.png",
      fullPage: true,
    });
  await admin.getByRole("button", { name: "90 days" }).click();
  await admin
    .getByText(/in the 90 days before/)
    .first()
    .waitFor();
  await admin.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await admin.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "the page must not scroll sideways on a phone",
  );
  if (shots)
    await admin.screenshot({
      path: shots + "/analytics-phone.png",
      fullPage: true,
    });
  await admin.getByRole("button", { name: "My activity" }).click();
  await admin.getByText("No listings yet.").waitFor();
  assert.equal(await admin.getByLabel("Sign-ins", { exact: true }).count(), 0);
  console.log("Analytics browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
