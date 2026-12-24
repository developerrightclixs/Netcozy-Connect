import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3107",
  db = await fixture(4881),
  first = "FirstPassword123!",
  second = "SecondPassword123!";
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3107",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4881",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
    },
    stdio: "ignore",
  },
);
const shots = process.env.SCREENSHOT_DIR;
let browser;
const auth = (page, action, data) =>
  page.evaluate(
    async (body) => {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    },
    { action, data },
  );
const open = async (path) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1000 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(base + path);
  return page;
};
const signup = async (page, email, name) => {
  const password = first;
  assert.equal(
    (await auth(page, "signup", { email, password, name })).status,
    200,
  );
  assert.equal(
    (await auth(page, "verify", { email, token: "123456" })).status,
    200,
  );
};
try {
  for (let i = 0; ; i++) {
    try {
      await fetch(base);
      break;
    } catch (e) {
      if (i > 60) throw e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  browser = await chromium.launch({ channel: "chrome" });
  const email = "rita@login.test";
  const oldDevice = await open("/login");
  await signup(oldDevice, email, "Rita Reset");
  // Unknown and known addresses get the same answer.
  const page = await open("/login");
  const unknown = await auth(page, "forgot", { email: "nobody@login.test" });
  const known = await auth(page, "forgot", { email });
  assert.deepEqual(unknown, known);
  if (shots) await page.screenshot({ path: shots + "/login.png" });
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill(email);
  if (shots) await page.screenshot({ path: shots + "/forgot-1.png" });
  await page.getByRole("button", { name: "Send reset code" }).click();
  await page.getByText("a reset code is on its way").waitFor();
  const save = async (code, password, confirmation = password) => {
    await page.getByLabel("Reset code").fill(code);
    await page.getByLabel("New password", { exact: true }).fill(password);
    await page.getByLabel("Confirm new password").fill(confirmation);
    await page.getByRole("button", { name: "Save new password" }).click();
  };
  await save("123456", second, "Different12345!");
  await page.getByText("Passwords do not match.").waitFor();
  await save("999999", second);
  await page.getByText("invalid or expired").waitFor();
  assert.equal(
    (await auth(page, "login", { email, password: first })).status,
    200,
    "a failed reset must not change the password",
  );
  if (shots) await page.screenshot({ path: shots + "/forgot-2.png" });
  await page.getByRole("button", { name: "Send a new code" }).click();
  await page.getByText("a reset code is on its way").waitFor();
  // Follow the button in the real email template, as the member would.
  const mail = (await readFile("supabase/templates/recovery.html", "utf8"))
    .replaceAll("https://www.netcozyconnect.com", base)
    .replace("#email={{ .Email }}", "#email=" + encodeURIComponent(email))
    .replaceAll("{{ .Email }}", email)
    .replaceAll("{{ .Token }}", "123456");
  assert.ok(!mail.includes("{{"));
  const inbox = await page.context().newPage();
  await inbox.setContent(mail);
  if (shots) await inbox.screenshot({ path: shots + "/reset-email.png" });
  await inbox.getByRole("link", { name: "Reset password" }).click();
  await inbox.getByText("Resetting the password for " + email).waitFor();
  assert.equal(inbox.url(), base + "/forgot-password");
  const fresh = inbox.getByLabel("New password", { exact: true });
  await fresh.fill(second);
  await inbox.getByLabel("Confirm new password").fill(second);
  await inbox.getByLabel("Show passwords").check();
  assert.equal(await fresh.getAttribute("type"), "text");
  if (shots) await inbox.screenshot({ path: shots + "/forgot-link.png" });
  await inbox.getByRole("button", { name: "Save new password" }).click();
  await inbox.waitForURL(base + "/dashboard");
  // Opening the used link again explains the problem and offers a new code.
  const reused = await open(
    "/forgot-password#email=" + encodeURIComponent(email) + "&code=123456",
  );
  await reused.getByLabel("New password", { exact: true }).fill(first);
  await reused.getByLabel("Confirm new password").fill(first);
  await reused.getByRole("button", { name: "Save new password" }).click();
  await reused.getByText("invalid or expired").waitFor();
  await reused.getByLabel("Reset code").waitFor();
  assert.equal(await reused.getByLabel("Email address").inputValue(), email);
  // The old password and every other device stop working.
  const other = await open("/login");
  assert.equal(
    (await auth(other, "login", { email, password: first })).status,
    400,
  );
  await oldDevice.goto(base + "/dashboard");
  await oldDevice.waitForURL(base + "/login");
  assert.equal(
    (await auth(other, "login", { email, password: second })).status,
    200,
  );
  // A code cannot be used twice, and short passwords never use one up.
  const again = { email, token: "123456", password: first };
  assert.equal((await auth(other, "reset", again)).status, 400);
  await auth(other, "forgot", { email });
  const short = await auth(other, "reset", { ...again, password: "short" });
  assert.match(short.body.error, /at least 12/);
  // Choosing the current password again is accepted.
  assert.equal(
    (await auth(other, "reset", { ...again, password: second })).status,
    200,
  );
  await other.goto(base + "/settings");
  const mine = other.getByLabel("Login history");
  await mine.getByText("Password reset", { exact: true }).nth(1).waitFor();
  await mine.getByText("(this device)").waitFor();
  assert.equal(await mine.getByRole("row").count(), 6);
  await mine.scrollIntoViewIfNeeded();
  if (shots) await other.screenshot({ path: shots + "/logins-own.png" });
  assert.notEqual(
    await other.evaluate(
      async () => (await fetch("/api/logins?everyone")).status,
    ),
    200,
  );
  const admin = await open("/login");
  await signup(admin, "ada@login.test", "Ada Admin");
  await db.promote("ada@login.test");
  await admin.goto(base + "/admin");
  const all = admin.getByLabel("Login history");
  await all.getByRole("row").nth(6).waitFor();
  assert.equal(await all.getByRole("row").count(), 7);
  // People who have not finished onboarding are still named.
  await all.getByLabel("Find a member").fill("rita");
  assert.equal(await all.getByRole("cell", { name: "Rita Reset" }).count(), 5);
  await all.getByLabel("Find a member").fill("");
  await all.scrollIntoViewIfNeeded();
  if (shots) await admin.screenshot({ path: shots + "/logins-admin.png" });
  // Administrators see who is online and can email a reset, not set a password.
  const members = admin.getByLabel("Members online"),
    row = (name) => members.getByRole("row").filter({ hasText: name });
  await row("Ada Admin").getByText("Online", { exact: true }).waitFor();
  await row("Rita Reset").getByText("Online", { exact: true }).waitFor();
  await members.getByText("2 of 2 members online now.").waitFor();
  await members.scrollIntoViewIfNeeded();
  if (shots) await admin.screenshot({ path: shots + "/members.png" });
  for (const page of [other, inbox]) await page.goto("about:blank");
  assert.equal(
    (await fetch(base + "/api/members")).status,
    401,
    "signed-out visitors see nothing",
  );
  const third = "ThirdPassword123!";
  assert.equal(
    (await auth(reused, "reset", { ...again, password: third })).status,
    400,
    "no code works before one is requested",
  );
  assert.equal(
    (await auth(reused, "login", { email, password: second })).status,
    200,
  );
  const refused = await reused.evaluate(async () => {
    const list = await fetch("/api/members");
    const { user } = await (await fetch("/api/core?view=workspace")).json();
    const send = await fetch("/api/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id }),
    });
    return [list.status, send.status];
  });
  assert.deepEqual(refused, [403, 403]);
  await reused.evaluate(() =>
    fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    }),
  );
  await members.getByLabel("Find by name or email").fill("RITA@");
  await row("Rita Reset").getByText("Last seen").waitFor();
  assert.equal(await row("Ada Admin").count(), 0);
  const ask = members.getByRole("button", {
    name: "Send password reset to " + email,
  });
  await ask.click();
  await members.getByRole("button", { name: "Cancel" }).click();
  await ask.click();
  if (shots) await admin.screenshot({ path: shots + "/members-reset.png" });
  await members.getByRole("button", { name: "Yes, send email" }).click();
  await members.getByText("Password reset email sent to " + email).waitFor();
  assert.equal(
    (await auth(reused, "reset", { ...again, password: third })).status,
    200,
  );
  // On a slow connection, buttons wait for the page's scripts. Otherwise the
  // browser submits the form itself: no code is sent, the referral is lost and
  // the password lands in the address bar.
  for (const [path, button] of [
    ["/signup?ref=ABCDEFABCDEF&for=yachts", /Create account/],
    ["/login", /Sign in/],
    ["/forgot-password", /Send reset code/],
  ]) {
    const slow = await (await browser.newContext()).newPage();
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    await slow.route("**/_next/static/**/*.js", async (route) => {
      await gate;
      await route.continue();
    });
    await slow.goto(base + path, { waitUntil: "commit" });
    const submit = slow.getByRole("button", { name: button });
    await submit.waitFor();
    assert.equal(await submit.isEnabled(), false, path);
    if (path.startsWith("/signup")) {
      await slow.getByLabel("Full name").fill("Slow Person");
      await slow.getByLabel("Email address").fill("slow@login.test");
      await slow.getByLabel("Password", { exact: true }).fill(first);
      await slow.getByLabel("Confirm password").fill(first);
    }
    release();
    if (path.startsWith("/signup")) {
      await submit.click();
      await slow.getByLabel("Confirmation code").fill("123456");
      assert.equal(slow.url(), base + path);
      const cookies = await slow.context().cookies();
      assert.equal(
        cookies.find((c) => c.name === "nc-ref")?.value,
        "ABCDEFABCDEF",
      );
    }
    await slow.context().close();
  }
  console.log("Login browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
