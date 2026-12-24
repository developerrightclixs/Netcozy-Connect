import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3109",
  db = await fixture(4883);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3109",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4883",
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
    ["signup", { email, name, password: "PropertyFixture123!" }],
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
const consent = (page) =>
  page.evaluate(async () =>
    fetch("/api/core", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "consent",
        data: { purpose: "matching", channel: "platform", granted: true },
      }),
    }).then((r) => r.status),
  );
const saved = (page) => page.getByText("Saved successfully.").waitFor();
const tab = (page, name) =>
  page.getByRole("tab", { name, exact: true }).click();
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const seller = await member("Sara Seller", "sara@property.test");
  const buyer = await member("Ben Buyer", "ben@property.test");
  const admin = await member("Ada Admin", "ada@property.test");
  await db.grantRole("sara@property.test", "SELLER");
  await db.promote("ada@property.test");
  assert.equal(await consent(buyer), 200);
  // The property page leads to the listing form for real estate.
  await seller.goto(base + "/properties");
  if (shots) await seller.screenshot({ path: shots + "/property-page.png" });
  await seller.getByRole("link", { name: "List a property" }).click();
  await seller.getByLabel("Listing module").waitFor();
  assert.equal(
    await seller.getByLabel("Listing module").inputValue(),
    "PROPERTY",
  );
  await seller.getByLabel("Listing title").fill("Marina flat");
  await seller.getByLabel("Listing region").fill("Dubai, UAE");
  await seller
    .getByLabel("Listing description")
    .fill("A bright flat close to the marina.");
  await seller.getByLabel("For sale or rent").selectOption("RENT");
  await seller.getByLabel("Property type").selectOption("APARTMENT");
  await seller.getByLabel("Bedrooms (0 if none)").fill("2");
  await seller.getByLabel("Size (square metres)").fill("85.5");
  await seller.getByLabel("Asking price / rent per month").fill("2500");
  assert.equal(await seller.getByLabel("Assigned agent").count(), 0);
  if (shots)
    await seller.screenshot({
      path: shots + "/property-form.png",
      fullPage: true,
    });
  await seller.getByRole("button", { name: "Save listing draft" }).click();
  await saved(seller);
  await seller
    .getByRole("button", { name: "Submit listing for review" })
    .click();
  await saved(seller);
  // With no agents on the platform, a yacht can still be listed.
  await seller.goto(base + "/marketplace?category=YACHT&tab=listings");
  await seller.getByLabel("Listing title").first().fill("Own yacht");
  await seller.getByLabel("Listing region").first().fill("Florida");
  await seller
    .getByLabel("Listing description")
    .first()
    .fill("A yacht sold by its owner.");
  await seller.getByLabel("Length (metres)").fill("20");
  await seller.getByLabel("Build year").fill("2020");
  await seller.getByLabel("Guest capacity").fill("8");
  await seller.getByLabel("Asking price / charter rate").first().fill("200000");
  if (shots)
    await seller.screenshot({
      path: shots + "/yacht-form.png",
      fullPage: true,
    });
  await seller.getByRole("button", { name: "Save listing draft" }).click();
  await saved(seller);
  await seller.getByRole("heading", { name: /Own yacht/ }).waitFor();
  // Nobody else sees it until an administrator approves it.
  await buyer.goto(base + "/properties");
  await buyer.getByRole("link", { name: "Browse member listings" }).click();
  await buyer.getByText("No member listings yet").waitFor();
  assert.equal(
    await buyer.getByLabel("Marketplace category").inputValue(),
    "PROPERTY",
  );
  assert.equal(await buyer.locator(".partner-card").count(), 4);
  await admin.goto(base + "/marketplace");
  await tab(admin, "Reviews");
  await admin.getByLabel("Publication decision").selectOption("PUBLISHED");
  await admin
    .getByLabel(/note|explanation/i)
    .first()
    .fill("Checked by admin");
  await admin.getByRole("checkbox").first().check();
  await admin
    .getByRole("button", { name: "Record publication review" })
    .click();
  await saved(admin);
  await buyer.reload();
  const card = buyer.getByRole("button", { name: /Marina flat/ });
  await card.getByText("/ month").waitFor();
  if (shots)
    await buyer.screenshot({
      path: shots + "/property-browse.png",
      fullPage: true,
    });
  await card.click();
  await buyer
    .getByLabel("Inquiry message")
    .fill("Is this flat still available?");
  await buyer.getByLabel(/I consent to share this inquiry/).check();
  await buyer.getByRole("button", { name: "Request details" }).click();
  await saved(buyer);
  await seller.reload();
  await tab(seller, "Inbox");
  await seller.getByText("Is this flat still available?").waitFor();
  if (shots) await seller.screenshot({ path: shots + "/property-inbox.png" });
  await seller.getByRole("button", { name: /Accept/ }).click();
  await saved(seller);
  await seller.goto(base + "/analytics");
  await seller
    .getByLabel("Responses to listings", { exact: true })
    .getByText("1", { exact: true })
    .first()
    .waitFor();
  await seller.getByText("Real estate", { exact: true }).waitFor();
  console.log("Property browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
