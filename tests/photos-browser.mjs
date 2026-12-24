import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3110",
  db = await fixture(4884);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3110",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4884",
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
    ["signup", { email, name, password: "PhotosFixture123!" }],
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
const saved = (page) => page.getByText("Saved successfully.").waitFor();
const tab = (page, name) =>
  page.getByRole("tab", { name, exact: true }).click();
// Every photo inside this element has really loaded.
const loaded = (page, selector, count) =>
  page.waitForFunction(
    ([s, n]) => {
      const all = [...document.querySelectorAll(s)];
      all.forEach((i) => i.scrollIntoView());
      return all.length === n && all.every((i) => i.naturalWidth > 0);
    },
    [selector, count],
  );
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const seller = await member("Sara Seller", "sara@photos.test");
  const buyer = await member("Ben Buyer", "ben@photos.test");
  const admin = await member("Ada Admin", "ada@photos.test");
  await db.grantRole("sara@photos.test", "SELLER");
  await db.promote("ada@photos.test");
  await seller.goto(base + "/marketplace?category=PROPERTY&tab=listings");
  await seller.getByLabel("Listing title").fill("Marina flat");
  await seller.getByLabel("Listing region").fill("Dubai, UAE");
  await seller
    .getByLabel("Listing description")
    .fill("A bright flat close to the marina.");
  await seller.getByLabel("Bedrooms (0 if none)").fill("2");
  await seller.getByLabel("Size (square metres)").fill("85");
  await seller.getByRole("button", { name: "Save listing draft" }).click();
  await saved(seller);
  // Three formats at once; each arrives as a small JPEG.
  const input = seller.getByLabel("Add photos");
  await input.setInputFiles([
    "public/partners/dubai.jpg",
    "public/partners/denver.webp",
    "public/partners/paris.webp",
  ]);
  await seller.getByText("Photos (3 of 8)").waitFor();
  await loaded(seller, ".photo-manager img", 3);
  const size = await seller
    .locator(".photo-manager img")
    .nth(1)
    .evaluate((i) => Math.max(i.naturalWidth, i.naturalHeight));
  assert.ok(size <= 1600, "photos are resized, got " + size);
  await input.setInputFiles({
    name: "notes.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("not a photo"),
  });
  await seller.getByText("notes.jpg could not be opened").waitFor();
  await seller.getByRole("button", { name: "Make cover" }).first().click();
  await saved(seller);
  await seller.getByRole("button", { name: "Remove photo 3" }).click();
  await seller.getByText("Photos (2 of 8)").waitFor();
  if (shots)
    await seller.screenshot({
      path: shots + "/photos-manage.png",
      fullPage: true,
    });
  await seller
    .getByRole("button", { name: "Submit listing for review" })
    .click();
  await seller.getByText("PENDING_REVIEW").waitFor();
  const approve = async () => {
    await admin.goto(base + "/marketplace");
    await tab(admin, "Reviews");
    await loaded(admin, ".photo-grid img", 2);
    await admin.getByLabel("Publication decision").selectOption("PUBLISHED");
    await admin
      .getByLabel(/note|explanation/i)
      .first()
      .fill("Photos checked");
    await admin.getByRole("checkbox").first().check();
    await admin
      .getByRole("button", { name: "Record publication review" })
      .click();
    await saved(admin);
  };
  await approve();
  await buyer.goto(base + "/marketplace?category=PROPERTY");
  await loaded(buyer, ".module-listing-card img", 1);
  if (shots) await buyer.screenshot({ path: shots + "/photos-card.png" });
  await buyer.getByRole("button", { name: /Marina flat/ }).click();
  await loaded(buyer, ".module-detail .photo-grid img", 2);
  if (shots)
    await buyer.screenshot({
      path: shots + "/photos-detail.png",
      fullPage: true,
    });
  // A new photo hides the listing until it is reviewed again.
  await seller.reload();
  await seller.getByText("turns this listing back into a draft").waitFor();
  await input.setInputFiles("public/partners/los-angeles.webp");
  await seller.getByText("Photos (3 of 8)").waitFor();
  await buyer.reload();
  await buyer.getByText("No member listings yet").waitFor();
  // Members cannot add photos to someone else's listing, or skip the checks.
  const { id } = await seller.evaluate(
    async () => (await (await fetch("/api/modules")).json()).owned[0],
  );
  const send = (page, bytes) =>
    page.evaluate(
      async ({ id, bytes }) => {
        const form = new FormData();
        form.set("listing_id", id);
        form.set("file", new Blob([new Uint8Array(bytes)]), "photo.jpg");
        return (
          await fetch("/api/listing-photos", { method: "POST", body: form })
        ).status;
      },
      { id, bytes },
    );
  assert.equal(await send(buyer, [255, 216, 255, 0]), 403);
  assert.equal(await send(seller, [1, 2, 3, 4]), 400);
  assert.equal(
    (await fetch(base + "/api/listing-photos", { method: "POST" })).status,
    403,
  );
  console.log("Photos browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
