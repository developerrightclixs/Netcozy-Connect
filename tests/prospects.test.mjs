import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  contact,
  employer,
  manualContact,
} from "../src/features/prospects/domain.mjs";
const fields = {
  Name: "Alex",
  Email: "Alex@example.org",
  Industry: "Real estate",
  Role: "Recruiter",
  Invite: true,
};
const person = contact({ id: "rec123", fields });
test("source validation and invitation permission", () => {
  for (const suffix of ["com", "co.uk", "fr", "ch", "nl", "com.example.org"]) {
    const job = employer({
      company_name: "Test",
      title: "Developer",
      url: "https://www.arbeitnow." + suffix + "/jobs/1",
    });
    assert.equal(Boolean(job), suffix !== "com.example.org");
  }
  assert.equal(person.email, "alex@example.org");
  for (const Invite of [false, undefined, "true"])
    assert.equal(
      contact({ id: "rec123", fields: { ...fields, Invite } }),
      null,
    );
  assert.equal(
    employer({ company_name: "Test", title: "IT", url: "https://example.org" }),
    null,
  );
});
test("private prospects, idempotent imports, send lock and registration", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select null::uuid$$;",
    );
    for (const file of [
      "202611100001_shared_core",
      "202612150011_prospects",
      "202612150012_manual_contacts",
    ])
      await db.exec(
        (
          await readFile("supabase/migrations/" + file + ".sql", "utf8")
        ).replace(/^\uFEFF/, ""),
      );
    const call = async (action, items = [], id = null) =>
      (
        await db.query("select nc_prospects($1,$2,$3) as data", [
          action,
          JSON.stringify(items),
          id,
        ])
      ).rows[0].data;
    await db.exec("set role authenticated");
    await assert.rejects(call("list"), /permission denied/);
    await db.exec("reset role;set role service_role");
    const job = employer({
      company_name: "Estate",
      title: "Property manager",
      url: "https://www.arbeitnow.com/jobs/1",
    });
    assert.equal(job.industry, "Real estate");
    assert.equal(
      await call("import", [job, person, { ...person, external_id: "rec999" }]),
      2,
    );
    assert.equal(await call("import", [job, person]), 0);
    const rows = await call("list"),
      id = rows.find((r) => r.email).id;
    assert.equal(await call("claim", [], rows.find((r) => !r.email).id), null);
    const claims = await Promise.all([
      call("claim", [], id),
      call("claim", [], id),
    ]);
    assert.equal(claims.filter(Boolean).length, 1);
    await call("sent", [], id);
    assert.equal(await call("claim", [], id), null);
    await db.exec(
      "reset role;insert into auth.users values(gen_random_uuid(),'Alex@example.org',now())",
    );
    assert.equal(
      (await call("list")).find((r) => r.email).status,
      "registered",
    );
    const input = {
      name: "Lee",
      kind: "Employer",
      industry: "Retail",
      email: "Lee@example.org",
    };
    assert.equal(manualContact.safeParse(input).success, false);
    const manual = manualContact.parse({ ...input, approved: true });
    assert.equal(manual.email, "lee@example.org");
    assert.equal(await call("import", [manual]), 1);
    assert.equal(await call("import", [manual]), 0);
    const saved = (await call("list")).find((r) => r.source === "Manual");
    assert.equal((await call("claim", [], saved.id)).email, manual.email);
    assert.equal(await call("claim", [], saved.id), null);
    await db.exec("update nc_profiles set onboarding_complete=true");
    assert.equal(
      (await call("list")).find((r) => r.email === person.email).status,
      "onboarded",
    );
  } finally {
    await db.close();
  }
});
