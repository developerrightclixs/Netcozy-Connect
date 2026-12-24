import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
import { partnerLinks } from "../src/features/partners/links.ts";
const base = "http://127.0.0.1:3105",
  db = await fixture(4879);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3105",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4879",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
    },
    stdio: "ignore",
  },
);
const shots = process.env.SCREENSHOT_DIR;
let browser;
// Signs in and checks that every card opens its site and leaves Netcozy open.
async function check(name, options) {
  const context = await browser.newContext(options);
  // Never contact the real partner sites from a test.
  await context.route(
    (url) => url.origin !== base,
    (route) => route.fulfill({ contentType: "text/html", body: "partner" }),
  );
  const page = await context.newPage();
  await page.goto(base + "/signup");
  const email = `partners-${name}@example.test`;
  for (const data of [
    { action: "signup", email, password: "PartnerFixture123!" },
    { action: "verify", email, token: "123456" },
  ])
    assert.equal(
      await page.evaluate(
        async ({ action, ...data }) =>
          (
            await fetch("/api/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action, data }),
            })
          ).status,
        data,
      ),
      200,
    );
  for (const [path, categories] of [
    ["/marketplace", ["YACHT", "AVIATION"]],
    ["/properties", ["PROPERTY"]],
  ]) {
    await page.goto(base + path);
    const cards = page.locator(".partner-card");
    await cards.first().waitFor();
    const expected = partnerLinks.filter((l) =>
      categories.includes(l.category),
    );
    assert.equal(await cards.count(), expected.length);
    for (const [i, link] of expected.entries()) {
      const card = cards.nth(i);
      await card.scrollIntoViewIfNeeded();
      await page.waitForFunction(
        (n) =>
          document.querySelectorAll(".partner-card img")[n].naturalWidth > 0,
        i,
      );
      const [popup] = await Promise.all([
        context.waitForEvent("page"),
        card.click(),
      ]);
      await popup.waitForURL(link.url);
      assert.equal(await popup.evaluate(() => window.opener), null);
      assert.equal(page.url(), base + path);
      await popup.close();
    }
    if (shots)
      await page.screenshot({
        path: `${shots}/${name}${path.replace("/", "-")}.png`,
      });
  }
  await page.goto(base + "/marketplace");
  await page.getByLabel("Marketplace category").selectOption("YACHT");
  await page.waitForFunction(
    () => document.querySelectorAll(".partner-card").length === 1,
  );
  for (const [path, text] of [
    ["/talent", "Opportunities and profiles are posted by members"],
    ["/events", "Only free registration is available for now."],
    ["/marketplace", "Check the seller and the item yourself"],
  ]) {
    await page.goto(base + path);
    await page.getByText(text).waitFor();
  }
  if (shots) await page.screenshot({ path: `${shots}/${name}-notice.png` });
  // The samples are hidden; new listings are real unless marked otherwise.
  await page.getByLabel("Marketplace category").selectOption("AVIATION");
  await page.getByText("No member listings yet").scrollIntoViewIfNeeded();
  assert.equal(await page.locator(".module-listing-card").count(), 0);
  if (shots) await page.screenshot({ path: `${shots}/${name}-empty.png` });
  await page.getByRole("button", { name: "Create a listing" }).click();
  assert.equal(
    await page.getByLabel("Listing module").inputValue(),
    "AVIATION",
  );
  assert.equal(
    await page.getByLabel("This is a made-up example").isChecked(),
    false,
  );
  await context.close();
}
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  await check("desktop", { viewport: { width: 1440, height: 1000 } });
  await check("tablet", {
    viewport: { width: 800, height: 1280 },
    hasTouch: true,
    isMobile: true,
  });
  console.log("Partner links browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close?.();
}
