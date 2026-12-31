import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3113",
  db = await fixture(4887);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3113",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4887",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      SUPABASE_SERVICE_ROLE_KEY: "service_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
      // The browser answers every invitation below, so no mail is contacted.
      INVITE_FROM: "info@netcozyconnect.com",
      INVITE_PASSWORD: "not-a-password",
    },
    stdio: "ignore",
  },
);
const shots = process.env.SCREENSHOT_DIR;
let browser;
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 1000 } })
  ).newPage();
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  const post = (path, body) =>
    page.evaluate(
      async ({ path, body }) =>
        (
          await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status,
      { path, body },
    );
  const email = "ada@invite.test";
  for (const [action, data] of [
    ["signup", { email, name: "Ada Admin", password: "InviteFixture123!" }],
    ["verify", { email, token: "123456" }],
  ])
    assert.equal(await post("/api/auth", { action, data }), 200);
  const contact = (n) => ({
    name: "P" + n,
    email: `p${n}@invite.test`,
    industry: "Retail",
    kind: "Employer",
    approved: true,
  });
  const many = (contacts) =>
    post("/api/prospects", { action: "add-many", contacts });
  assert.equal(await many([contact(1)]), 403);
  await db.promote(email);
  // The server repeats the checks of the form.
  assert.equal(await many([]), 400);
  assert.equal(await many([{ ...contact(1), approved: false }]), 400);
  assert.equal(await many([{ ...contact(1), email: "wrong" }]), 400);
  assert.equal(
    await many(Array.from({ length: 101 }, (_, i) => contact(i))),
    400,
  );
  // Stands in for the mail server: two are accepted, then the limit is reached.
  let accepted = 0,
    limit = 2;
  const invited = [];
  await page.route("**/api/prospects", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action !== "invite") return route.continue();
    if (accepted >= limit)
      return route.fulfill({
        status: 429,
        json: { message: "You have reached your daily invitation limit." },
      });
    accepted++;
    await db.db.exec("reset role");
    const { rows } = await db.db.query(
      "update nc_private.prospects set state='sent',sent_at=now() where id=$1 returning email",
      [body.id],
    );
    invited.push(rows[0].email);
    const response = await route.fetch({
      postData: JSON.stringify({ action: "list" }),
    });
    await route.fulfill({ response });
  });
  await page.goto(base + "/admin");
  if (!(await page.getByRole("button", { name: "View prospects" }).count()))
    await page.goto(base + "/pipeline");
  await page.getByRole("button", { name: "View prospects" }).click();
  await page.getByText("Invite many people").click();
  const box = page.getByLabel("Email addresses"),
    send = page.getByRole("button", { name: "Send invitations" });
  await box.fill("one@invite.test, nobody, two@invite.test");
  await page.getByText("Correct or remove: nobody").waitFor();
  assert.equal(await send.isDisabled(), true);
  await box.fill(
    'one@invite.test, "Two, Tom" <two@invite.test>, three@invite.test, ONE@invite.test, ada@invite.test',
  );
  await page.getByText("4 valid, 1 repeated").waitFor();
  await page.getByLabel("Industry for everyone").fill("Retail");
  const agreed = page.getByLabel(/Everyone listed requested/);
  await agreed.check();
  if (shots)
    await page.screenshot({ path: shots + "/invite-many.png", fullPage: true });
  page.on("dialog", (d) => d.accept());
  await send.click();
  await page.getByText(/2 of 4 invitations sent\./).waitFor();
  assert.deepEqual(invited, ["one@invite.test", "two@invite.test"]);
  await page
    .getByText(/ada@invite\.test: not saved: already a member/)
    .waitFor();
  if (shots)
    await page.screenshot({
      path: shots + "/invite-limit.png",
      fullPage: true,
    });
  // Those left stay in the box; consent is asked again before sending them.
  assert.match(await box.inputValue(), /^"three" <three@invite\.test>$/);
  assert.equal(await agreed.isChecked(), false);
  limit = 9;
  await box.fill("one@invite.test," + (await box.inputValue()));
  await agreed.check();
  await send.click();
  await page.getByText(/1 of 2 invitations sent\./).waitFor();
  await page.getByText("one@invite.test: already invited").waitFor();
  assert.deepEqual(invited.slice(2), ["three@invite.test"]);
  assert.equal(await box.inputValue(), "");
  await box.fill("four@invite.test");
  await agreed.check();
  await page.getByRole("button", { name: "Save without sending" }).click();
  await page.getByText(/1 contacts are saved and ready to invite/).waitFor();
  assert.equal(invited.length, 3);
  console.log("Bulk invitation browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
