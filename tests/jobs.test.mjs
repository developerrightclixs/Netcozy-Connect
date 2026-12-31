import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
import {
  applicantSchema,
  jobFieldsSchema,
  MAX_JOB_FILE_BYTES,
  readAnswers,
  readJobFile,
} from "../src/features/jobs/domain.ts";
const bucket = "netcozy-job-applications";
const custom = (over = {}) => ({
  id: "visa",
  label: "Do you need a visa?",
  type: "YES_NO",
  required: true,
  options: [],
  ...over,
});
const person = {
  full_name: "Ana Applicant",
  email: "Ana@jobs.test",
  phone: "+971 50 123 4567",
  linkedin_url: "linkedin.com/in/ana",
  social_url: "https://instagram.com/ana",
};
test("every standard field is mandatory and checked", () => {
  const ok = applicantSchema.parse(person);
  assert.equal(ok.linkedin_url, "https://linkedin.com/in/ana");
  for (const key of Object.keys(person))
    assert.equal(
      applicantSchema.safeParse({ ...person, [key]: " " }).success,
      false,
      key,
    );
  for (const bad of [
    { linkedin_url: "https://linkedin.com.evil.test/in/ana" },
    { linkedin_url: "https://linkedin.com/" },
    { social_url: "javascript:alert(1)" },
    { social_url: "https://user:pass@site.test/" },
    { phone: "call me" },
    { phone: "+1 2" },
    { email: "ana" },
  ])
    assert.equal(
      applicantSchema.safeParse({ ...person, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
});
test("custom fields and their answers are checked", () => {
  assert.ok(jobFieldsSchema.safeParse([custom()]).success);
  for (const bad of [
    [custom(), custom()],
    [custom({ type: "CHOICE", options: ["One"] })],
    [custom({ options: ["Extra"] })],
    [custom({ type: "FILE" })],
    Array.from({ length: 16 }, (_, i) => custom({ id: "f" + i })),
  ])
    assert.equal(jobFieldsSchema.safeParse(bad).success, false);
  const answer = (type, value, over = {}) =>
    readAnswers([custom({ type, ...over })], () => value)[0]?.value;
  assert.equal(answer("TEXT", "", { required: false }), undefined);
  assert.equal(answer("LINK", "example.com/a"), "https://example.com/a");
  assert.equal(answer("DATE", "2027-02-28"), "2027-02-28");
  assert.equal(answer("NUMBER", "12.5"), "12.5");
  for (const [type, value] of [
    ["TEXT", " "],
    ["TEXT", "x".repeat(301)],
    ["NUMBER", "many"],
    ["DATE", "2027-02-30"],
    ["YES_NO", "Maybe"],
    ["CHOICE", "Third"],
    ["LINK", "javascript:alert(1)"],
  ])
    assert.throws(() => answer(type, value, { options: ["First", "Second"] }));
});
test("files are accepted by content and size, not by name", () => {
  const bytes = (start, size = 100) => {
    const b = new Uint8Array(size);
    b.set(typeof start === "string" ? Buffer.from(start) : start);
    return b;
  };
  assert.deepEqual(readJobFile(bytes("%PDF-1.7"), 'My "CV"\r\n.exe'), {
    mime: "application/pdf",
    name: "My CV.pdf",
  });
  assert.equal(
    readJobFile(bytes("PK\x03\x04 word/document.xml"), "a.docx").name,
    "a.docx",
  );
  assert.ok(readJobFile(bytes("%PDF-", MAX_JOB_FILE_BYTES), "a.pdf"));
  for (const bad of [
    new Uint8Array(),
    bytes("%PDF-", MAX_JOB_FILE_BYTES + 1),
    bytes("<html>"),
    bytes("PK\x03\x04 other.zip"),
    bytes("PK\x03\x04 word/document.xml word/vbaProject.bin"),
  ])
    assert.equal(readJobFile(bad, "cv.pdf"), null);
});
test("super admins publish only their own jobs", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile(
      "supabase/migrations/202701010026_super_admin_jobs.sql",
      "utf8",
    ),
  );
  const [boss, admin, recruiter] = Array.from({ length: 3 }, () =>
    randomUUID(),
  );
  for (const id of [boss, admin, recruiter])
    await db.query("insert into auth.users(id,email) values($1::uuid,$1)", [
      id,
    ]);
  await db.query(
    "insert into nc_roles values($1,'SUPER_ADMIN'),($2,'ADMIN'),($3,'RECRUITER')",
    [boss, admin, recruiter],
  );
  const as = async (user, sql, args) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
    await db.exec("set role authenticated");
    return (await db.query(sql, args)).rows[0]?.r;
  };
  const listing = {
    module: "TALENT",
    title: "Deckhand",
    region: "Dubai",
    summary: "Help run the yacht every day.",
    facts: {
      kind: "JOB",
      skills: ["sailing"],
      remote: false,
      engagement: "Full time",
    },
    price_minor: 0,
    currency: "USD",
    is_demo: false,
    agent_id: null,
  };
  const save = (user) =>
    as(user, "select nc_save_job_post($1,'[]') as r", [
      JSON.stringify(listing),
    ]);
  const publish = (user, id) =>
    as(user, "select nc_publish_own_job($1) as r", [id]);
  const action = (user, input) =>
    as(user, "select nc_market_listing_action($1) as r", [
      JSON.stringify(input),
    ]);
  for (const user of [admin, recruiter]) {
    const own = await save(user);
    await assert.rejects(publish(user, own.id), /Super admin required/);
    await assert.rejects(publish(boss, own.id), /own unpublished job/);
  }
  const draft = await save(boss);
  assert.equal((await publish(boss, draft.id)).status, "PUBLISHED");
  await assert.rejects(publish(boss, draft.id), /own unpublished job/);
  // A job that already waits for approval can be published as well.
  const waiting = await save(boss);
  await action(boss, { id: waiting.id, action: "submit" });
  await assert.rejects(
    action(boss, {
      id: waiting.id,
      action: "review",
      decision: "PUBLISHED",
      note: "My own",
      acknowledge: true,
    }),
    /Independent administrator/,
  );
  assert.equal((await publish(boss, waiting.id)).status, "PUBLISHED");
  await db.exec("reset role");
  assert.equal(
    (await db.query("select jsonb_array_length(nc_public_jobs()) as n")).rows[0]
      .n,
    2,
  );
  const { rows } = await db.query(
    "select owner_id=reviewer_id as own,decision from nc_market_reviews",
  );
  assert.deepEqual(rows, Array(2).fill({ own: true, decision: "PUBLISHED" }));
  // Other kinds of listings still cannot be reviewed by their owner.
  await assert.rejects(
    db.query(
      "insert into nc_market_reviews(listing_id,owner_id,reviewer_id,revision,decision,note,snapshot) values($1,$2,$2,9,'PUBLISHED','My own car','{\"module\":\"VEHICLE\"}')",
      [draft.id, boss],
    ),
    /nc_market_reviews_check/,
  );
});
test("job applications: public pages, limits, private processing", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile(
      "supabase/migrations/202612310025_job_applications.sql",
      "utf8",
    ),
  );
  const [recruiter, other, admin, member] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  for (const id of [recruiter, other, admin, member])
    await db.query("insert into auth.users(id,email) values($1::uuid,$1)", [
      id,
    ]);
  await db.query(
    "insert into nc_roles values($1,'RECRUITER'),($2,'RECRUITER'),($3,'ADMIN')",
    [recruiter, other, admin],
  );
  const run = async (role, user, sql, args) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec("set role " + role);
    return (await db.query(sql, args)).rows;
  };
  const rpc = async (role, user, name, ...args) =>
    (
      await run(
        role,
        user,
        `select nc_${name}(${args.map((_, i) => "$" + (i + 1)).join()}) as r`,
        args.map((a) => (a && typeof a === "object" ? JSON.stringify(a) : a)),
      )
    )[0].r;
  const as = (user, name, ...args) => rpc("authenticated", user, name, ...args);
  const server = (name, ...args) => rpc("service_role", null, name, ...args);
  const listing = {
    module: "TALENT",
    title: "Deckhand",
    region: "Dubai",
    summary: "Help run the yacht every day.",
    facts: {
      kind: "JOB",
      skills: ["sailing"],
      remote: false,
      engagement: "Full time",
    },
    price_minor: 0,
    currency: "USD",
    is_demo: false,
    agent_id: null,
  };
  const publish = async (id) => {
    await as(recruiter, "market_listing_action", { id, action: "submit" });
    await as(admin, "market_listing_action", {
      id,
      action: "review",
      decision: "PUBLISHED",
      note: "Checked",
      acknowledge: true,
    });
  };
  await assert.rejects(as(member, "save_job_post", listing, []), /role/);
  for (const bad of [
    [custom({ type: "FILE" })],
    [custom({ required: "yes" })],
    [custom({ label: " " })],
    [custom({ type: "CHOICE", options: ["One"] })],
    [custom({ extra: 1 })],
    [custom(), custom()],
    [null],
    {},
  ])
    await assert.rejects(as(recruiter, "save_job_post", listing, bad));
  let job = await as(recruiter, "save_job_post", listing, [custom()]);
  assert.deepEqual(await server("public_jobs", null), [], "drafts are private");
  await publish(job.id);
  // A job saved the old way stays members-only.
  const old = await as(recruiter, "save_market_listing", listing);
  await publish(old.id);
  const open = await server("public_jobs", null);
  assert.deepEqual(
    open.map((j) => j.id),
    [job.id],
  );
  assert.equal("owner_id" in open[0], false);
  assert.deepEqual(open[0].fields, [custom()]);
  assert.deepEqual(await as(member, "job_form_list", [job.id, old.id]), {
    [job.id]: [custom()],
  });
  // Only the application server can apply on behalf of visitors.
  const visitor = "a".repeat(64);
  const check = {
    action: "check",
    listing_id: job.id,
    revision: job.revision,
    visitor,
  };
  for (const role of ["anon", "authenticated"])
    for (const [name, arg] of [
      ["job_apply", check],
      ["public_jobs", null],
    ])
      await assert.rejects(
        rpc(role, role === "anon" ? null : member, name, arg),
        /permission denied/,
      );
  assert.equal(await server("job_apply", { ...check, revision: 9 }), "changed");
  assert.equal(
    await server("job_apply", { ...check, listing_id: old.id }),
    "closed",
  );
  const apply = async (over = {}) => {
    const id = randomUUID();
    for (const file of ["cv", "document"])
      await run(
        "service_role",
        null,
        "insert into storage.objects(bucket_id,name,metadata) values($1,$2,'{}')",
        [bucket, id + "/" + file],
      );
    assert.equal(
      await server("job_apply", {
        ...applicantSchema.parse(person),
        action: "submit",
        id,
        listing_id: job.id,
        revision: job.revision,
        answers: [{ label: "Visa", type: "YES_NO", value: "No" }],
        consent: true,
        cv_name: "cv.pdf",
        document_name: "letter.pdf",
        ...over,
      }),
      "ok",
    );
    return id;
  };
  await assert.rejects(
    server("job_apply", {
      ...applicantSchema.parse(person),
      action: "submit",
      id: randomUUID(),
      listing_id: job.id,
      revision: job.revision,
      answers: [],
      consent: true,
      cv_name: "cv.pdf",
      document_name: "letter.pdf",
    }),
    /Uploaded files/,
  );
  await assert.rejects(apply({ consent: false }), /Consent/);
  await assert.rejects(apply({ linkedin_url: "https://evil.test/" }), /check/);
  await assert.rejects(apply({ phone: null }), /null value/);
  for (let i = 0; i < 20; i++)
    assert.equal(await server("job_apply", check), "ok");
  assert.equal(await server("job_apply", check), "limit");
  assert.equal(
    await server("job_apply", { ...check, visitor: "b".repeat(64) }),
    "ok",
  );
  const first = await apply(),
    second = await apply({ full_name: "Ana Again" });
  // The recruiter and administrators see applications; nobody else does.
  const list = (user, input = {}) => as(user, "job_applicants", input);
  const files = async (user) =>
    (
      await run(
        "authenticated",
        user,
        "select name from storage.objects where bucket_id=$1",
        [bucket],
      )
    ).length;
  for (const [user, count] of [
    [recruiter, 2],
    [admin, 2],
    [other, 0],
    [member, 0],
  ]) {
    assert.equal((await list(user)).total, count);
    assert.equal(await files(user), count * 2);
  }
  await assert.rejects(list(null), /Authentication/);
  const mine = await list(recruiter);
  assert.deepEqual(mine.counts, { NEW: 2 });
  assert.equal(mine.rows.find((r) => r.id === second).earlier, 1);
  assert.equal((await list(recruiter, { search: "again" })).total, 1);
  assert.equal((await list(recruiter, { search: "100%" })).total, 0);
  assert.equal((await list(recruiter, { listing_id: old.id })).total, 0);
  const act = (user, input) =>
    as(user, "job_applicant_action", { id: first, ...input });
  const move = { action: "update", status: "INTERVIEW", note: "Call Monday" };
  for (const user of [other, member, null])
    await assert.rejects(act(user, move), /not found/);
  await act(recruiter, move);
  await assert.rejects(act(recruiter, { ...move, status: "LOST" }), /check/);
  await assert.rejects(act(recruiter, { ...move, note: " " }), /new status/);
  await act(admin, { ...move, note: "Seen" });
  const moved = (await list(recruiter, { status: "INTERVIEW" })).rows;
  assert.deepEqual(
    moved[0].events.map((e) => [e.status, e.note]),
    [
      ["INTERVIEW", "Call Monday"],
      [null, "Seen"],
    ],
  );
  await assert.rejects(
    run("authenticated", recruiter, "delete from nc_job_applications"),
    /permission denied/,
  );
  // Applications count as responses in Analytics.
  const stats = await as(recruiter, "analytics", 7, false);
  assert.equal(stats.series.responses.daily.at(-1), 2);
  // Deleting removes the files first, then the application.
  await assert.rejects(act(recruiter, { action: "delete" }), /files first/);
  const erase = (user) =>
    run(
      "authenticated",
      user,
      "delete from storage.objects where split_part(name,'/',1)=$1 returning id",
      [first],
    );
  assert.equal((await erase(other)).length, 0);
  assert.equal((await erase(recruiter)).length, 2);
  await act(recruiter, { action: "delete" });
  assert.equal((await list(admin)).total, 1);
  // Without the recruiter role, applicant details are out of reach.
  await run(
    "postgres",
    null,
    "delete from nc_roles where user_id=$1 and role='RECRUITER'",
    [recruiter],
  );
  assert.equal((await list(recruiter)).total, 0);
  assert.equal(await files(recruiter), 0);
  assert.deepEqual(await server("public_jobs", null), []);
  await run("postgres", null, "insert into nc_roles values($1,'RECRUITER')", [
    recruiter,
  ]);
  // Changing the questions closes the page until the next review.
  job = await as(recruiter, "save_job_post", { ...listing, id: job.id }, []);
  assert.equal(job.status, "DRAFT");
  assert.deepEqual(await server("public_jobs", null), []);
  assert.equal(await server("job_apply", check), "closed");
});
