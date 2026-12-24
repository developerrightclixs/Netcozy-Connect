import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3111",
  db = await fixture(4885);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3111",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4885",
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
    ["signup", { email, name, password: "BulkFixture123!" }],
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
const head =
  "title,region,description,offer,property_type,bedrooms,area_sqm,price,currency\r\n";
const row = (n) =>
  `Flat ${String(n).padStart(3, "0")},Dubai,A bright flat close to the marina.,SALE,APARTMENT,2,85,"250,000",USD\r\n`;
const flats = (from, to) =>
  head +
  Array.from({ length: to - from + 1 }, (_, i) => row(from + i)).join("");
const file = (text) => ({
  name: "listings.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(text),
});
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const seller = await member("Sara Seller", "sara@bulk.test");
  await seller.goto(base + "/marketplace?category=PROPERTY&tab=listings");
  const panel = seller.getByLabel("Add many listings");
  await panel.getByText("Turn on the Seller profile type").waitFor();
  assert.equal(await seller.getByText(/preview|development/i).count(), 0);
  await db.grantRole("sara@bulk.test", "SELLER");
  await seller.reload();
  const [download] = await Promise.all([
    seller.waitForEvent("download"),
    panel.getByRole("link", { name: /Download the sample file/ }).click(),
  ]);
  assert.equal(download.suggestedFilename(), "netcozy-real-estate.csv");
  const sample = await readFile(await download.path(), "utf8");
  assert.ok(sample.includes(head.trim()));
  const input = panel.getByLabel(/Your CSV file/);
  await input.setInputFiles(file(sample));
  await panel.getByText("This is the example.").waitFor();
  await input.setInputFiles(
    file(head + row(1) + row(2).replace("SALE", "SWAP")),
  );
  await panel.getByText("offer must be SALE or RENT.").waitFor();
  assert.ok(
    await panel.getByRole("button", { name: "Create 2 drafts" }).isDisabled(),
  );
  if (shots)
    await seller.screenshot({
      path: shots + "/bulk-errors.png",
      fullPage: true,
    });
  await input.setInputFiles(file(flats(1, 60)));
  await panel.getByText("60 listings are ready").waitFor();
  if (shots) await panel.screenshot({ path: shots + "/bulk-ready.png" });
  await panel.getByRole("button", { name: "Create 60 drafts" }).click();
  await seller.getByText("60 drafts created.").waitFor();
  await seller.getByRole("heading", { name: /Flat 001/ }).waitFor();
  assert.equal(
    await seller.getByRole("button", { name: "Older listings" }).count(),
    0,
  );
  // Overlapping rows are skipped, and listings past 100 stay reachable.
  await input.setInputFiles(file(flats(41, 110)));
  await panel.getByRole("button", { name: "Create 70 drafts" }).click();
  await seller.getByText("50 drafts created. 20 skipped").waitFor();
  const cards = seller.locator("article.claim-row");
  assert.equal(await cards.count(), 100);
  await seller.getByRole("button", { name: "Older listings" }).click();
  await seller.getByText("Page 2 of your listings").waitFor();
  await seller.waitForFunction(
    () => document.querySelectorAll("article.claim-row").length === 10,
  );
  // The Inbox names a listing that is not among the latest 100.
  await seller.getByRole("button", { name: "Newer listings" }).click();
  await seller.getByText("Page 1 of your listings").waitFor();
  const buyer = await member("Ben Buyer", "ben@bulk.test");
  const old = await db.inquireLast("ben@bulk.test");
  await seller.reload();
  await seller.getByRole("tab", { name: "Inbox", exact: true }).click();
  await seller.getByRole("heading", { name: new RegExp(old) }).waitFor();
  await buyer.close();
  // The server checks the rows again.
  const status = await seller.evaluate(async () => {
    const r = await fetch("/api/modules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "listings-import",
        data: [{ module: "PROPERTY", title: "x" }],
      }),
    });
    return r.status;
  });
  assert.equal(status, 400);
  console.log("Bulk browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
