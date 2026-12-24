import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3100";
const testDb = await fixture();
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3100",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4874",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let output = "";
app.stdout.on("data", (c) => (output += c));
app.stderr.on("data", (c) => (output += c));
let browser, page;
async function waitFor(check, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Timed out: " + label);
}
try {
  await waitFor(async () => {
    const r = await fetch(base);
    return r.ok;
  }, "application startup");
  const csrf = await fetch(base + "/api/core", {
    method: "POST",
    headers: {
      Origin: "https://outside.invalid",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action: "identity", data: {} }),
  });
  assert.equal(csrf.status, 403);
  const unauthorized = await fetch(base + "/api/core");
  assert.equal(unauthorized.status, 401);
  const invalidInput = await fetch(base + "/api/auth", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "signup",
      data: { email: "validation@example.test", password: "short" },
    }),
  });
  assert.equal(invalidInput.status, 400);
  const inputError = await invalidInput.json();
  assert.equal(inputError.code, "AUTH_INPUT");
  assert.match(inputError.error, /at least 12/);
  testDb.limitNext("/auth/v1/resend", "over_email_send_rate_limit", 90);
  const limited = await fetch(base + "/api/auth", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "resend",
      data: { email: "limit@example.test" },
    }),
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "90");
  const limitedBody = await limited.json();
  assert.equal(limitedBody.code, "AUTH_EMAIL_RATE_LIMITED");
  assert.equal(limitedBody.retryAfterSeconds, 90);
  assert.doesNotMatch(limitedBody.error, /private provider/);
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  page = await context.newPage();
  let errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  const branding = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  for (const route of ["/", "/login", "/signup"]) {
    await branding.goto(base + route);
    const logo = branding.locator("img.brand-logo:visible");
    await logo.waitFor();
    assert.ok(
      await logo.evaluate((image) =>
        image.decode().then(() => image.naturalWidth),
      ),
    );
  }
  await branding.close();
  await page.getByRole("link", { name: "Get started", exact: false }).click();
  await page.getByLabel("Full name").fill("Alex at Signup");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("phase1@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("LocalFixturePassword123!");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("LocalFixturePassword123!");
  let signupRequests = 0;
  page.on("request", (r) => {
    if (
      r.url().endsWith("/api/auth") &&
      r.method() === "POST" &&
      r.postDataJSON()?.action === "signup"
    )
      signupRequests++;
  });
  testDb.limitNext("/auth/v1/signup", "over_email_send_rate_limit", 2);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("alert").filter({ hasText: "email service" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Create account" }).isDisabled(),
    true,
  );
  await waitFor(
    () => page.getByRole("button", { name: "Create account" }).isEnabled(),
    "provider retry cooldown",
  );
  assert.equal(signupRequests, 1, "The UI must not automatically retry signup");
  await page.getByRole("button", { name: "Create account" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Check your email" })
    .waitFor();
  await page
    .getByRole("heading", { name: "Verify your email", exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Email", { exact: true }).inputValue(),
    "phase1@example.test",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Resend code", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Verify email", exact: true })
      .isEnabled(),
    true,
  );
  await page.getByLabel("Confirmation code").fill("000000");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await page.locator(".notice.error").waitFor();
  assert.ok(page.url().endsWith("/signup"));
  await page.getByLabel("Confirmation code").fill("123456");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await page.waitForURL("**/dashboard");
  const logo = page.locator("img.brand-logo:visible");
  await logo.waitFor();
  await logo.evaluate((image) => image.decode());
  await page.goto(base);
  await page.getByRole("link", { name: "Alex at Signup", exact: true }).click();
  await page.waitForURL("**/dashboard");
  await page
    .getByRole("link", { name: "Complete your profile", exact: true })
    .click();
  await page.waitForURL("**/onboarding");
  await page.getByRole("button", { name: "Continue", exact: false }).click();
  await page.getByRole("button", { name: "Run demo identity check" }).click();
  await page.getByText("DEMO_PASSED", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Continue", exact: false }).click();
  await page.getByLabel("Display name", { exact: true }).fill("Alex Founder");
  await page.getByLabel("Region", { exact: true }).fill("Texas");
  await page.getByLabel("Skills, separated by commas").fill("testing, ux");
  await page.getByLabel("Your first goal").fill("Find product testers");
  await page
    .getByRole("checkbox", {
      name: "I opt in to platform matching",
      exact: false,
    })
    .check();
  await page
    .getByRole("button", { name: "Save profile & discover matches" })
    .click();
  await page
    .getByRole("dialog", { name: /You joined as/ })
    .getByRole("button", { name: "Continue →" })
    .click();
  await page.waitForURL("**/dashboard");
  await page.getByRole("heading", { name: "Welcome, Alex." }).waitFor();
  await page.goto(base);
  await page.getByRole("link", { name: "Alex Founder", exact: true }).click();
  await page.waitForURL("**/dashboard");
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Discover matches", exact: false })
    .click();
  await page.getByRole("heading", { name: "2 relevant matches" }).waitFor();
  assert.ok(
    (await page.getByText("FICTITIOUS DEMO", { exact: true }).count()) === 2,
  );
  await page
    .getByRole("button", { name: "Save match", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Saved ✓" }).waitFor();
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Profile & goals", exact: false })
    .click();
  await page.getByText("Add another goal", { exact: true }).click();
  const addGoal = page
    .locator("details")
    .filter({ hasText: "Add another goal" });
  await addGoal
    .getByLabel("Industry", { exact: true })
    .selectOption("business");
  await addGoal
    .getByLabel("Your intent", { exact: true })
    .selectOption("partner");
  await addGoal
    .getByLabel("Their intent", { exact: true })
    .selectOption("partner");
  await addGoal
    .getByLabel("Goal", { exact: true })
    .fill("Build business partnerships");
  await addGoal.getByLabel("Region", { exact: true }).fill("Texas");
  await addGoal.getByRole("button", { name: "Add goal", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Discover matches", exact: false })
    .click();
  await page.getByRole("heading", { name: "4 relevant matches" }).waitFor();
  await page.locator(".filter-bar select").selectOption("business");
  await page.getByRole("heading", { name: "2 relevant matches" }).waitFor();
  await page.getByLabel("Search name").fill("Business partnerships");
  await page.getByRole("button", { name: "Save search", exact: true }).click();
  await page
    .getByRole("button", { name: "Business partnerships", exact: true })
    .waitFor();
  await page.locator(".filter-bar select").selectOption("");
  await page.getByRole("heading", { name: "4 relevant matches" }).waitFor();
  await page
    .getByRole("button", { name: "Business partnerships", exact: true })
    .click();
  await page.getByRole("heading", { name: "2 relevant matches" }).waitFor();
  await page
    .getByRole("link", { name: "Prepare introduction" })
    .first()
    .click();
  await page.getByRole("button", { name: "Prepare draft" }).click();
  await page.getByLabel("Your message", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "I reviewed this saved draft" })
    .click();
  await page.getByText("Reviewed", { exact: true }).waitFor();
  await page.getByLabel("Track in pipeline").selectOption("RECRUITMENT");
  await page.getByRole("button", { name: "Add to pipeline" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "My pipeline" })
    .click();
  await page.getByLabel("Stage", { exact: true }).selectOption("SENT");
  await page
    .getByRole("checkbox", { name: "I am manually recording", exact: false })
    .check();
  await page.getByRole("button", { name: "Update stage" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page.getByRole("link", { name: "Privacy & settings" }).click();
  await page.getByRole("button", { name: "Withdraw", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Discover matches", exact: false })
    .click();
  await page.getByRole("heading", { name: "0 relevant matches" }).waitFor();
  // Prove server-side consent, send and role guards cannot be bypassed by the UI.
  const checks = await page.evaluate(async () => {
    const post = async (action, data) => {
      const r = await fetch("/api/core", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      return r.status;
    };
    return {
      send: await post("send", { channel: "whatsapp" }),
      role: await post("role", {
        user_id: "10000000-0000-4000-8000-000000000001",
        role: "ADMIN",
        remove: false,
      }),
    };
  });
  assert.equal(checks.send, 400);
  assert.equal(checks.role, 403);
  // A missing access token must refresh using the server-held refresh cookie.
  await context.clearCookies({ name: "nc-access" });
  await page.goto(base + "/dashboard");
  await page.getByRole("heading", { name: "Welcome, Alex." }).waitFor();
  const refreshed = await context.cookies();
  assert.ok(refreshed.find((c) => c.name === "nc-access")?.httpOnly);
  assert.ok(refreshed.find((c) => c.name === "nc-refresh")?.httpOnly);
  await testDb.promote("phase1@example.test");
  await page.goto(base + "/admin");
  await page.getByRole("heading", { name: "Members & roles" }).waitFor();
  await page.getByRole("heading", { name: "Matching weights" }).waitFor();
  await page.getByLabel("Template key", { exact: true }).fill("browser-test");
  await page.getByLabel("Title", { exact: true }).fill("Browser introduction");
  await page
    .getByLabel("Body", { exact: true })
    .fill("Hello {{name}}, let us discuss {{goal}}.");
  await page
    .getByRole("checkbox", { name: "Approve this version", exact: false })
    .check();
  await page.getByRole("button", { name: "Create template version" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page.setViewportSize({ width: 900, height: 620 });
  const sidebar = page.locator(".sidebar");
  const sidebarLayout = await sidebar.evaluate((element) => {
    const brand = element.querySelector(".brand");
    const text = document.createRange();
    text.selectNodeContents(brand.querySelector("span"));
    return {
      scrollable: element.scrollHeight > element.clientHeight,
      scrollbarWidth: getComputedStyle(element).scrollbarWidth,
      nameFits:
        text.getBoundingClientRect().right <=
        brand.getBoundingClientRect().right,
    };
  });
  assert.deepEqual(sidebarLayout, {
    scrollable: true,
    scrollbarWidth: "thin",
    nameFits: true,
  });
  const expandedWidth = (await sidebar.boundingBox()).width;
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const expandSidebar = page.getByRole("button", { name: "Expand sidebar" });
  assert.equal(await expandSidebar.getAttribute("aria-expanded"), "false");
  assert.ok((await sidebar.boundingBox()).width < expandedWidth);
  const overviewLink = sidebar.getByRole("link", { name: "Overview" });
  assert.equal(
    await overviewLink.locator(".sidebar-link-label").isVisible(),
    false,
  );
  await overviewLink.click();
  await page.waitForURL("**/dashboard");
  await expandSidebar.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/dashboard");
  await expandSidebar.click();
  assert.equal(
    await overviewLink.locator(".sidebar-link-label").isVisible(),
    true,
  );
  await page.getByRole("heading", { name: "Welcome, Alex." }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: ".npm-cache/phase1-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: ".npm-cache/phase1-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
  const cookies = await context.cookies();
  assert.equal(
    cookies.some((c) => c.name === "nc-access" || c.name === "nc-refresh"),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: browser + real server routes + PostgreSQL/RLS workflow (simulated Supabase Auth), consent revocation, blocked sends/role escalation, admin templates, mobile overflow, logout.",
  );
} catch (error) {
  if (page) {
    console.error("Test page:", await page.locator("body").innerText());
    await page.screenshot({
      path: ".npm-cache/browser-failure.png",
      fullPage: true,
    });
  }
  console.error(error);
  console.error(output.slice(-1800));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  app.kill();
  app.stdout.destroy();
  app.stderr.destroy();
  await testDb.close();
}
