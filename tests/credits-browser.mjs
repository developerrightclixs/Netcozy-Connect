import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3106",
  db = await fixture(4880),
  password = "CreditFixture123!";
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3106",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4880",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      SUPABASE_SERVICE_ROLE_KEY: "service_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
      // Every invitation below stops at a limit before mail is contacted.
      INVITE_FROM: "info@netcozyconnect.com",
      INVITE_PASSWORD: "not-a-password",
      INVITE_DAILY_CAP: "1",
    },
    stdio: "ignore",
  },
);
const shots = process.env.SCREENSHOT_DIR;
let browser;
const post = (page, path, body) =>
  page.evaluate(
    async ({ path, body }) => {
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    },
    { path, body },
  );
async function ok(page, path, body) {
  const result = await post(page, path, body);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
}
async function member(name, link = "/signup", landing = "/dashboard") {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1000 },
  });
  await context.route(
    (url) => url.origin !== base,
    (route) => route.fulfill({ contentType: "text/html", body: "partner" }),
  );
  const page = await context.newPage(),
    email = name.split(" ")[0].toLowerCase() + "@credits.test";
  await page.goto(new URL(link, base).href);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /Create account/ }).click();
  await page.getByLabel("Confirmation code").fill("123456");
  await page.getByRole("button", { name: "Verify email" }).click();
  await page.waitForURL(base + landing);
  return { page, context, email };
}
const balance = (page) =>
  page.locator(".stat").filter({ hasText: "Credit balance" }).locator("strong");
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const owner = await member("Olive Owner");
  await owner.page.goto(base + "/credits");
  const linkInput = owner.page.getByLabel("Your referral link");
  assert.match(await linkInput.inputValue(), /\/signup\?ref=[A-F0-9]{12}$/);
  await owner.page.getByLabel("What is this link for?").selectOption("yachts");
  const link = await linkInput.inputValue();
  assert.match(link, /\?ref=[A-F0-9]{12}&for=yachts$/);
  // Joining through the link pays only once onboarding is finished.
  const friend = await member("Fred Friend", link, "/onboarding");
  await owner.page.reload();
  await owner.page
    .locator(".stat")
    .filter({ hasText: "People who joined" })
    .getByText("1", { exact: true })
    .waitFor();
  assert.equal(await balance(owner.page).innerText(), "0");
  // The yacht link fills in the first goal and ends on the yacht page.
  const f = friend.page;
  await f.getByText("You were invited for Buying a yacht").waitFor();
  assert.equal(await f.getByLabel("Industry").inputValue(), "yachts-aviation");
  assert.equal(await f.getByLabel("Your intent").inputValue(), "buy");
  if (shots) await f.screenshot({ path: shots + "/purpose-step1.png" });
  await f.getByRole("button", { name: "Continue →" }).click();
  await f.getByRole("button", { name: "Run demo identity check" }).click();
  await f.getByRole("button", { name: "Continue →" }).click();
  assert.equal(
    await f.getByLabel("Your first goal").inputValue(),
    "Find a yacht or boat",
  );
  assert.equal(
    await f.getByLabel("Connect with people looking to").inputValue(),
    "sell",
  );
  await f.getByLabel(/I opt in to platform matching/).check();
  await f.getByRole("button", { name: /Save profile & discover/ }).click();
  await f.getByRole("dialog", { name: "You joined as a Member" }).waitFor();
  await f.getByRole("button", { name: "Continue →" }).click();
  await f.waitForURL(base + "/marketplace?category=YACHT");
  assert.equal(
    await f.getByLabel("Marketplace category").inputValue(),
    "YACHT",
  );
  await f.getByRole("link", { name: /Yachts & boats/ }).waitFor();
  if (shots) await f.screenshot({ path: shots + "/purpose-landing.png" });
  assert.deepEqual(
    (await friend.context.cookies())
      .map((c) => c.name)
      .filter((name) => ["nc-ref", "nc-for"].includes(name)),
    [],
  );
  await owner.page.reload();
  await balance(owner.page).waitFor();
  assert.equal(await balance(owner.page).innerText(), "10");
  await owner.page
    .getByLabel(/Credits to use/)
    .first()
    .fill("2");
  await owner.page.getByRole("button", { name: "Use credits" }).first().click();
  await owner.page.getByText("10 extra available").waitFor();
  assert.equal(await balance(owner.page).innerText(), "8");
  // A selling link fills in the seller side and opens the listing form.
  const seller = await member(
    "Sally Seller",
    link.replace("for=yachts", "for=sell-aircraft"),
    "/onboarding",
  );
  const p = seller.page;
  assert.equal(await p.getByLabel("Your intent").inputValue(), "sell");
  await p.getByRole("button", { name: "Continue →" }).click();
  await p.getByRole("button", { name: "Run demo identity check" }).click();
  await p.getByRole("button", { name: "Continue →" }).click();
  assert.equal(
    await p.getByLabel("Your first goal").inputValue(),
    "Sell an aircraft",
  );
  await p.getByLabel(/I opt in to platform matching/).check();
  await p.getByRole("button", { name: /Save profile & discover/ }).click();
  const popup = p.getByRole("dialog", { name: "You joined as a Seller" });
  await popup.waitFor();
  if (shots) await p.screenshot({ path: shots + "/profile-type-popup.png" });
  await popup.getByRole("button", { name: "Recruiter" }).click();
  await p
    .getByRole("dialog", { name: "You joined as a Seller, Recruiter" })
    .getByRole("button", { name: "Continue →" })
    .click();
  await p.waitForURL(base + "/marketplace?category=AVIATION&tab=listings");
  assert.equal(await p.getByLabel("Listing module").inputValue(), "AVIATION");
  // The new seller can save a draft at once, and can change type later.
  const vehicle = {
    action: "listing-save",
    data: {
      module: "VEHICLE",
      title: "Sally's car",
      region: "Texas",
      summary: "Fictitious vehicle for this test only.",
      facts: {
        make: "Test",
        model: "One",
        year: 2020,
        mileage_km: 10,
        fuel: "Petrol",
        seller_type: "DEALER",
      },
      price_minor: 1000,
      currency: "USD",
      is_demo: true,
      agent_id: null,
    },
  };
  await ok(p, "/api/modules", vehicle);
  await p.goto(base + "/onboarding");
  const types = p.getByLabel("Your profile type");
  p.once("dialog", (d) => d.accept());
  await types.getByRole("button", { name: "Seller", exact: true }).click();
  await types.getByText("Turn on", { exact: true }).nth(1).waitFor();
  assert.notEqual((await post(p, "/api/modules", vehicle)).status, 200);
  if (shots)
    await p.screenshot({ path: shots + "/profile-types.png", fullPage: true });
  // Partner link: added by the owner, approved by an admin, visited by a member.
  const listing = randomUUID();
  for (const role of ["SELLER", "AGENT"]) await db.grantRole(owner.email, role);
  await db.db.exec("reset role");
  await db.db.query(
    "insert into nc_market_listings select (jsonb_populate_record(l,jsonb_build_object('id',$1::text,'title','Owner car','owner_id',(select id from auth.users where email=$2)))).* from nc_market_listings l where status='PUBLISHED' and module='VEHICLE' limit 1",
    [listing, owner.email],
  );
  await owner.page.reload();
  await owner.page.getByLabel("Link title").fill("Harbour tickets");
  await owner.page
    .getByLabel("Link address")
    .fill("https://tickets.example.org/?ref=olive");
  await owner.page.getByRole("button", { name: "Add partner link" }).click();
  await owner.page.getByText("Link sent for approval.").waitFor();
  const admin = await member("Ada Admin");
  assert.equal(
    (
      await post(admin.page, "/api/credits", {
        action: "admin",
        change: { action: "reward", referral_credits: 999 },
      })
    ).status,
    403,
  );
  await db.promote(admin.email);
  await admin.page.goto(base + "/admin");
  const panel = admin.page.getByLabel("Credits and referrals");
  await panel.getByText(/Latest referrals/).click();
  await panel
    .getByText(/Olive Owner|Member/)
    .filter({ hasText: "for Buying a yacht or boat" })
    .waitFor();
  await panel.getByRole("button", { name: "Approve link" }).click();
  await panel.getByText("Link approved.").waitFor();
  if (shots) {
    await panel.screenshot({ path: shots + "/credits-admin.png" });
    await owner.page.screenshot({
      path: shots + "/credits-member.png",
      fullPage: true,
    });
  }
  await friend.page.goto(base + "/marketplace");
  await friend.page.getByRole("button", { name: /Owner car/ }).click();
  const [visit] = await Promise.all([
    friend.context.waitForEvent("page"),
    friend.page.getByRole("link", { name: /Harbour tickets/ }).click(),
  ]);
  await visit.waitForURL("https://tickets.example.org/?ref=olive");
  await owner.page.reload();
  await owner.page.getByText("1 clicks from 1 people").waitFor();
  // Signed-out visitors are sent to sign in, not to the partner site.
  const guest = await (await browser.newContext()).newPage();
  const go = await friend.page.goto(base + "/marketplace").then(async () => {
    await friend.page.getByRole("button", { name: /Owner car/ }).click();
    return friend.page
      .getByRole("link", { name: /Harbour tickets/ })
      .getAttribute("href");
  });
  await guest.goto(base + go);
  assert.equal(guest.url(), base + "/login");
  // Invitation limits: personal first, then the company-wide cap with a refund.
  const saved = await ok(admin.page, "/api/prospects", {
    action: "add",
    contact: {
      name: "Pat",
      email: "pat@credits.test",
      industry: "Retail",
      kind: "Employer",
      approved: true,
    },
  });
  const invite = { action: "invite", id: saved.rows[0].id };
  const limit = (free_per_day) =>
    ok(admin.page, "/api/credits", {
      action: "admin",
      change: {
        action: "feature",
        id: "invitations",
        free_per_day,
        extra_per_credit: 5,
      },
    });
  await limit(0);
  let result = await post(admin.page, "/api/prospects", invite);
  assert.equal(result.status, 429);
  assert.match(result.body.message, /Use credits/);
  await limit(1);
  await ok(admin.page, "/api/prospects", {
    action: "add",
    contact: {
      name: "Sam",
      email: "sam@credits.test",
      industry: "Retail",
      kind: "Employer",
      approved: true,
    },
  });
  await db.db.exec("reset role");
  await db.db.query(
    "update nc_private.prospects set state='sent',sent_at=now() where email='sam@credits.test'",
  );
  result = await post(admin.page, "/api/prospects", invite);
  assert.equal(result.status, 429);
  assert.match(result.body.message, /No credits were used/);
  const usage = await admin.page.evaluate(async () =>
    (await fetch("/api/credits")).json(),
  );
  assert.equal(usage.features[0].used, 0);
  console.log("Credits browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
