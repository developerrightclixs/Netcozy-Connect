import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { fixture } from "./fixtures/supabase.mjs";
const base = "http://127.0.0.1:3112",
  db = await fixture(4886);
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3112",
    "--hostname",
    "127.0.0.1",
  ],
  {
    env: {
      ...process.env,
      SUPABASE_URL: "http://127.0.0.1:4886",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_fixture",
      SUPABASE_SERVICE_ROLE_KEY: "service_test_fixture",
      APP_BASE_URL: base,
      NODE_ENV: "production",
    },
    stdio: "ignore",
  },
);
const shots = process.env.SCREENSHOT_DIR;
let browser;
const shot = (page, name) =>
  shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
async function visitor(viewport = { width: 1440, height: 1000 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.setDefaultTimeout(15000);
  return page;
}
async function member(name, email) {
  const page = await visitor();
  await page.goto(base + "/login");
  for (const [action, data] of [
    ["signup", { email, name, password: "JobsFixture123!" }],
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
const pdf = (name, size = 2000) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(size)]),
});
try {
  for (let n = 0; ; n++) {
    if (await fetch(base + "/login").catch(() => null)) break;
    if (n > 100) throw new Error("Timed out waiting for application");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const recruiter = await member("Rita Recruiter", "rita@jobs.test");
  const other = await member("Omar Other", "omar@jobs.test");
  const admin = await member("Ada Admin", "ada@jobs.test");
  await db.grantRole("rita@jobs.test", "RECRUITER");
  await db.grantRole("omar@jobs.test", "RECRUITER");
  await db.promote("ada@jobs.test");
  // The recruiter creates a job with custom fields.
  await recruiter.goto(base + "/talent");
  await tab(recruiter, "Your listings");
  await recruiter.getByLabel("Listing title").fill("Yacht deckhand");
  await recruiter.getByLabel("Listing region").fill("Dubai, UAE");
  await recruiter
    .getByLabel("Listing description")
    .fill("Help run a 40 metre yacht.\nTwo weeks on, two weeks off.");
  await recruiter
    .getByLabel("Required skills (comma separated)")
    .fill("sailing, safety");
  await recruiter
    .getByLabel("Engagement / compensation terms")
    .fill("Full time, monthly pay");
  await recruiter.getByLabel("Compensation amount").fill("2500");
  // Ticking the example box warns that the job will not be public.
  const example = recruiter.getByLabel("This is a made-up example"),
    warning = recruiter.getByText("This job will not appear on the public");
  assert.equal(await warning.count(), 0);
  await example.check();
  await warning.waitFor();
  await shot(recruiter, "job-demo-warning");
  await example.uncheck();
  assert.equal(await warning.count(), 0);
  const add = recruiter.getByRole("button", { name: "Add custom field" });
  const question = recruiter.getByLabel("Field name or question");
  await add.click();
  await question.nth(0).fill("Years at sea");
  await recruiter.getByLabel("Answer type").nth(0).selectOption("NUMBER");
  await recruiter.getByLabel("Mandatory").nth(0).check();
  await add.click();
  await question.nth(1).fill("Preferred base");
  await recruiter.getByLabel("Answer type").nth(1).selectOption("CHOICE");
  await recruiter.getByLabel("Options, one per line").fill("Dubai\nMonaco\n");
  await add.click();
  await question.nth(2).fill("Remove me");
  await recruiter.getByRole("button", { name: "Remove field" }).nth(2).click();
  await recruiter.getByRole("button", { name: "Move up" }).nth(1).click();
  await shot(recruiter, "jobs-create");
  await recruiter.getByRole("button", { name: "Save listing draft" }).click();
  await saved(recruiter);
  assert.equal(await question.count(), 2, "only the saved job keeps its form");
  await recruiter
    .getByRole("button", { name: "Submit listing for review" })
    .click();
  await recruiter.getByText("PENDING_REVIEW").waitFor();
  const guest = await visitor();
  await guest.goto(base + "/jobs");
  await guest.getByText("No open jobs right now").waitFor();
  await admin.goto(base + "/talent");
  await tab(admin, "Reviews");
  await admin.getByText("Years at sea (number, mandatory)").waitFor();
  await admin.getByLabel("Publication decision").selectOption("PUBLISHED");
  await admin.getByLabel("Publication review note").fill("Checked");
  await admin.getByRole("checkbox").first().check();
  await admin
    .getByRole("button", { name: "Record publication review" })
    .click();
  await saved(admin);
  // A visitor without an account finds the job and applies.
  await guest.goto(base + "/");
  await guest.getByRole("link", { name: "Jobs", exact: true }).click();
  await guest.getByText("1 open job", { exact: true }).waitFor();
  await shot(guest, "jobs-list");
  await guest.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await shot(guest, "jobs-list-mobile");
  await guest.setViewportSize({ width: 1440, height: 1000 });
  await guest.getByRole("link", { name: "Yacht deckhand" }).click();
  await guest.getByRole("heading", { name: "Apply for this job" }).waitFor();
  const send = guest.getByRole("button", { name: "Send application" });
  const labels = await guest
    .locator("form :is(input,select,textarea):required")
    .evaluateAll((all) => all.map((i) => i.name.replace(/custom-.*/, "own")));
  assert.deepEqual(labels, [
    "full_name",
    "email",
    "phone",
    "linkedin_url",
    "social_url",
    "cv",
    "document",
    "own",
    "consent",
  ]);
  await guest.getByLabel("Full name").fill("Ana Applicant");
  await guest.getByLabel("Email").fill("ana@example.test");
  await guest.getByLabel("Telephone").fill("+971 50 123 4567");
  await guest.getByLabel("LinkedIn profile").fill("https://example.test/ana");
  await guest.getByLabel("Social profile").fill("instagram.com/ana");
  const cv = guest.locator('input[name="cv"]'),
    extra = guest.locator('input[name="document"]');
  await cv.setInputFiles(pdf("Ana big.pdf", 2097152));
  assert.match(
    await cv.evaluate((i) => i.validationMessage),
    /larger than 2 MB/,
  );
  await cv.setInputFiles(pdf("Ana CV.pdf", 2097152 - 9));
  await extra.setInputFiles({
    ...pdf("letter.pdf"),
    buffer: Buffer.from("<html>not a pdf</html>"),
  });
  await guest.getByLabel("Years at sea").fill("4");
  await guest.getByLabel("Preferred base (optional)").selectOption("Monaco");
  await guest.getByRole("checkbox").check();
  await send.click();
  await guest.getByText("Enter the link to your LinkedIn profile").waitFor();
  await guest.getByLabel("LinkedIn profile").fill("linkedin.com/in/ana");
  await send.click();
  await guest.getByText("Your additional document must be a PDF").waitFor();
  await extra.setInputFiles(pdf("Ana letter.pdf", 2097152 - 9));
  await shot(guest, "jobs-apply");
  await send.click();
  await guest.getByText("Your application was sent.").waitFor();
  // The recruiter processes the application.
  await tab(recruiter, "Applicants");
  const card = recruiter.getByLabel("Applicant Ana Applicant");
  await card.waitFor();
  await card.getByText("Monaco").waitFor();
  await card.getByRole("link", { name: "https://instagram.com/ana" }).waitFor();
  const { id } = await recruiter.evaluate(
    async () => (await (await fetch("/api/job-applications")).json()).rows[0],
  );
  const href = await card
    .getByRole("link", { name: "Ana CV.pdf" })
    .getAttribute("href");
  const file = await recruiter.context().request.get(base + href);
  assert.equal(file.status(), 200);
  assert.equal((await file.body()).length, 2097152);
  assert.match(file.url(), /&download=Ana%20CV\.pdf$/);
  await card.getByLabel("Stage").selectOption("INTERVIEW");
  await card.getByLabel("Private note").fill("Call on Monday");
  await card.getByRole("button", { name: "Save" }).click();
  await recruiter.getByText("Ana Applicant was updated.").waitFor();
  await recruiter.getByRole("button", { name: "Interview (1)" }).click();
  await card.getByText("History and notes (1)").click();
  await card.getByText("Moved to Interview · Call on Monday").waitFor();
  await shot(recruiter, "jobs-applicants");
  await recruiter.getByRole("button", { name: "New (0)" }).click();
  await recruiter.getByText("No applicants here yet").waitFor();
  // Another recruiter and visitors reach neither the details nor the files.
  await other.goto(base + "/talent");
  await tab(other, "Applicants");
  await other.getByText("No applicants here yet").waitFor();
  assert.equal((await other.context().request.get(base + href)).status(), 404);
  assert.equal((await guest.context().request.get(base + href)).status(), 401);
  const act = (page, body) =>
    page.evaluate(
      async (b) =>
        (
          await fetch("/api/job-applications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(b),
          })
        ).status,
      body,
    );
  assert.notEqual(await act(other, { action: "delete", id }), 200);
  assert.equal(
    (await fetch(base + "/api/apply", { method: "POST" })).status,
    403,
  );
  await tab(admin, "Applicants");
  await admin.getByLabel("Applicant Ana Applicant").waitFor();
  assert.equal(
    (await recruiter.context().request.get(base + href)).status(),
    200,
    "a refused delete keeps the files",
  );
  // Deleting removes the application and both files.
  await recruiter.getByRole("button", { name: "All (1)" }).click();
  await card.getByRole("button", { name: "Delete application" }).click();
  await card.getByRole("button", { name: "Delete for good" }).click();
  await recruiter
    .getByText("The application and its files were deleted.")
    .waitFor();
  // Editing the form closes the page, also for someone who has it open.
  const late = await visitor({ width: 390, height: 844 });
  await late.goto(guest.url());
  await late.getByRole("heading", { name: "Apply for this job" }).waitFor();
  assert.ok(
    await late.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "no sideways scrolling on a phone",
  );
  await shot(late, "jobs-mobile");
  await recruiter.reload();
  await tab(recruiter, "Your listings");
  await recruiter.getByRole("link", { name: "Open public job page" }).waitFor();
  await recruiter.getByText("Edit listing", { exact: true }).click();
  assert.equal(await question.nth(0).inputValue(), "Preferred base");
  await question.nth(0).fill("Home port");
  await recruiter.getByRole("button", { name: "Save revised listing" }).click();
  await saved(recruiter);
  await late.getByLabel("Full name").fill("Leo Late");
  await late.getByLabel("Email").fill("leo@example.test");
  await late.getByLabel("Telephone").fill("0501234567");
  await late.getByLabel("LinkedIn profile").fill("linkedin.com/in/leo");
  await late.getByLabel("Social profile").fill("x.com/leo");
  await late.locator('input[name="cv"]').setInputFiles(pdf("a.pdf"));
  await late.locator('input[name="document"]').setInputFiles(pdf("b.pdf"));
  await late.getByLabel("Years at sea").fill("1");
  await late.getByRole("checkbox").check();
  await late.getByRole("button", { name: "Send application" }).click();
  await late.getByText("no longer open for applications").waitFor();
  await late.reload();
  await late.getByText("This job is not open").waitFor();
  // A super administrator's own job goes live without a second administrator.
  await admin.goto(base + "/talent");
  await tab(admin, "Your listings");
  await admin.getByLabel("Listing title").fill("Harbour manager");
  await admin.getByLabel("Listing region").fill("Monaco");
  await admin
    .getByLabel("Listing description")
    .fill("Manage the harbour office every day.");
  await admin.getByLabel("Required skills (comma separated)").fill("planning");
  await admin
    .getByLabel("Engagement / compensation terms")
    .fill("Full time, monthly pay");
  await admin.getByLabel("Compensation amount").fill("3000");
  await admin.getByRole("button", { name: "Save listing draft" }).click();
  await saved(admin);
  await shot(admin, "jobs-publish-now");
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Publish now" }).click();
  await admin.getByRole("link", { name: "Open public job page" }).waitFor();
  await guest.goto(base + "/jobs");
  await guest.getByRole("link", { name: "Harbour manager" }).waitFor();
  // A recruiter gets no such button, and is told who must approve.
  await recruiter.reload();
  await tab(recruiter, "Your listings");
  await recruiter
    .getByRole("button", { name: "Submit listing for review" })
    .click();
  await recruiter
    .getByText("Waiting for another administrator to approve it.")
    .waitFor();
  assert.equal(
    await recruiter.getByRole("button", { name: "Publish now" }).count(),
    0,
  );
  console.log("Jobs browser check passed");
} finally {
  await browser?.close();
  app.kill();
  await db.close();
}
