import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
import { purposes } from "../src/features/credits/purposes.ts";
import { profileTypes } from "../src/features/core/domain.ts";
import { creditAction } from "../src/features/credits/domain.ts";
const [A, B, C, ADMIN] = Array.from({ length: 4 }, () => randomUUID());
async function setup(t) {
  const db = await database();
  t.after(() => db.close());
  const root = async (sql, args) => {
    await db.exec("reset role");
    return db.query(sql, args);
  };
  const as = async (user, fn, ...args) => {
    await root("select set_config('request.jwt.claim.sub',$1,false)", [user]);
    await db.exec("set role authenticated");
    const marks = args.map((_, i) => "$" + (i + 1)).join(",");
    return (await db.query(`select public.nc_${fn}(${marks}) as r`, args))
      .rows[0].r;
  };
  const use = async (user, undo = null) => {
    await db.exec("reset role;set role service_role");
    return (
      await db.query("select nc_use_feature($1,'invitations',$2) as r", [
        user,
        undo,
      ])
    ).rows[0].r;
  };
  const join = (id, code, purpose) =>
    root(
      "insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1::uuid,$1||'@example.test',now(),$2)",
      [
        id,
        JSON.stringify(
          code ? { referral_code: code, referral_purpose: purpose } : {},
        ),
      ],
    );
  const onboard = async (id) => {
    await as(id, "demo_identity");
    await as(
      id,
      "complete_onboarding",
      JSON.stringify({
        display_name: "Person",
        headline: "",
        region: "",
        skills: [],
        linkedin_url: "",
        goal_id: randomUUID(),
        industry: "talent",
        intent: "work",
        target_intent: "hire",
        title: "Find work",
        matching_consent: true,
      }),
    );
  };
  const balance = async (id) => (await as(id, "credit_overview")).balance;
  await join(A);
  await join(ADMIN);
  await root("insert into nc_roles values($1,'ADMIN')", [ADMIN]);
  return { db, root, as, use, join, onboard, balance };
}
test("a referral is paid once, only after onboarding", async (t) => {
  const { root, as, join, onboard, balance } = await setup(t);
  const { code } = await as(A, "credit_overview");
  assert.match(code, /^[A-F0-9]{12}$/);
  assert.equal((await as(A, "credit_overview")).code, code);
  await join(B, code.toLowerCase());
  assert.equal((await as(A, "credit_overview")).joined, 1);
  assert.equal(await balance(A), 0);
  // Setting the profile flag directly is not onboarding.
  await as(B, "claim_referral", "BADC0DE00000");
  await onboard(B);
  await onboard(B);
  assert.equal(await balance(A), 10);
  // Self-referral, unknown codes and already onboarded members earn nothing.
  await join(C, "NOT-A-CODE");
  await as(A, "claim_referral", code);
  await onboard(A);
  await onboard(C);
  await as(C, "claim_referral", code);
  await onboard(C);
  assert.equal(await balance(A), 10);
  // LinkedIn path: the code is claimed just before onboarding.
  const [linkedin, unconfirmed] = [randomUUID(), randomUUID()];
  await join(linkedin);
  await as(linkedin, "claim_referral", code);
  await onboard(linkedin);
  assert.equal(await balance(A), 20);
  await join(unconfirmed, code);
  await root("update auth.users set email_confirmed_at=null where id=$1", [
    unconfirmed,
  ]);
  await onboard(unconfirmed);
  assert.equal(await balance(A), 20);
});
test("credits extend the daily limit and cannot be forged or overspent", async (t) => {
  const { db, root, as, use, balance } = await setup(t);
  await as(
    ADMIN,
    "credit_admin",
    JSON.stringify({
      action: "feature",
      id: "invitations",
      free_per_day: 2,
      extra_per_credit: 3,
    }),
  );
  assert.deepEqual(
    [await use(A), await use(A), await use(A)],
    ["free", "free", "limit"],
  );
  assert.equal(await as(A, "spend_credits", "invitations", 1), "insufficient");
  await root(
    "insert into nc_private.credit_ledger(user_id,amount,detail) values($1,2,'Test')",
    [A],
  );
  for (const bad of [0, -5])
    await assert.rejects(
      as(A, "spend_credits", "invitations", bad),
      /Invalid credit amount/,
    );
  assert.equal(await as(A, "spend_credits", "invitations", 3), "insufficient");
  assert.equal(await as(A, "spend_credits", "invitations", 2), "ok");
  assert.equal(await balance(A), 0);
  assert.equal(await use(A), "extra");
  assert.equal(await use(A, "extra"), "undone");
  assert.equal((await as(A, "credit_overview")).features[0].extra, 6);
  assert.equal(await use(A, "free"), "undone");
  assert.equal(await use(A), "free");
  // Yesterday's usage does not count today, and one user never affects another.
  await root("update nc_private.feature_usage set day=day-1");
  assert.equal(await use(A), "free");
  assert.equal(await use(ADMIN), "free");
  await as(A, "credit_overview");
  for (const sql of [
    "select * from nc_private.credit_ledger",
    `insert into nc_private.credit_ledger(user_id,amount,detail) values('${A}',99,'x')`,
    `select nc_private.award_referral('${A}')`,
    `select nc_private.credit_balance('${A}')`,
    `select nc_use_feature('${A}','invitations','extra')`,
  ])
    await assert.rejects(db.query(sql), /permission denied/);
  await assert.rejects(as(A, "credit_admin", null), /Administrator required/);
  await db.exec("reset role;set role anon");
  await assert.rejects(
    db.query("select nc_credit_overview()"),
    /permission denied/,
  );
});
test("partner links need approval and count other people's visits", async (t) => {
  const { root, as, join } = await setup(t);
  await join(B);
  const listing = randomUUID();
  await root(
    `insert into nc_market_listings select (jsonb_populate_record(l,$1::jsonb)).* from nc_market_listings l where module='VEHICLE' limit 1`,
    [
      JSON.stringify({
        id: listing,
        owner_id: A,
        title: "Owned listing",
        status: "PUBLISHED",
      }),
    ],
  );
  const link = {
    listing_id: listing,
    title: "Event tickets",
    category: "TICKETS",
    url: "https://tickets.example.org/?ref=abc",
  };
  await assert.rejects(
    as(B, "partner_link", JSON.stringify(link)),
    /ownership required/,
  );
  for (const url of [
    "http://example.org/",
    "javascript:alert(1)",
    "https://good.example@evil.test/",
    "https://evil.test\\good.example/",
  ])
    await assert.rejects(
      as(A, "partner_link", JSON.stringify({ ...link, url })),
      /check constraint/,
    );
  await as(A, "partner_link", JSON.stringify(link));
  const { id } = (await as(A, "credit_overview")).links[0];
  assert.deepEqual(await as(B, "listing_links", listing), []);
  assert.equal(await as(B, "open_link", id), null);
  await as(
    ADMIN,
    "credit_admin",
    JSON.stringify({ action: "review", id, status: "APPROVED" }),
  );
  // Approved links stay hidden while the listing itself is hidden.
  assert.deepEqual(await as(B, "listing_links", listing), []);
  assert.equal(await as(B, "open_link", id), null);
  await root("insert into nc_roles values($1,'SELLER'),($1,'AGENT')", [A]);
  assert.equal(
    (await as(B, "listing_links", listing))[0].site,
    "tickets.example.org",
  );
  assert.equal(await as(B, "open_link", id), link.url);
  assert.equal(await as(B, "open_link", id), link.url);
  assert.equal(await as(A, "open_link", id), link.url);
  const [mine] = (await as(A, "credit_overview")).links;
  assert.deepEqual([mine.clicks, mine.people], [2, 1]);
  await as(B, "partner_link", JSON.stringify({ remove: id }));
  assert.equal((await as(A, "credit_overview")).links.length, 1);
  await as(A, "partner_link", JSON.stringify({ remove: id }));
  assert.equal((await as(A, "credit_overview")).links.length, 0);
});
test("request validation rejects unsafe links and amounts", () => {
  const add = (url) =>
    creditAction.safeParse({
      action: "link-add",
      listing_id: randomUUID(),
      title: "Tickets",
      category: "TICKETS",
      url,
    }).success;
  assert.equal(add("https://example.org/a?ref=1"), true);
  for (const url of [
    "http://example.org",
    "javascript:alert(1)",
    "https://a:b@example.org",
    "example.org",
  ])
    assert.equal(add(url), false);
  for (const credits of [0, -1, 1.5, 1001])
    assert.equal(
      creditAction.safeParse({
        action: "spend",
        feature: "invitations",
        credits,
      }).success,
      false,
    );
});
test("referral purpose is recorded and unknown purposes never block signup", async (t) => {
  const { db, root, as, join } = await setup(t);
  // Running the migration again must be harmless.
  await root("select 1");
  await db.exec(
    await readFile(
      "supabase/migrations/202612240016_referral_purpose.sql",
      "utf8",
    ),
  );
  const { code } = await as(A, "credit_overview");
  const claimed = randomUUID();
  await join(B, code, "yachts");
  await join(C, code, "not-a-purpose");
  await join(claimed);
  await as(claimed, "claim_referral", code, "jobs");
  const { referrals } = await as(ADMIN, "credit_admin", null);
  const found = Object.fromEntries(referrals.map((r) => [r.id, r.purpose]));
  assert.deepEqual(found, { [B]: "yachts", [C]: null, [claimed]: "jobs" });
  // The app and the database must accept the same purposes.
  for (const key of Object.keys(purposes)) {
    const id = randomUUID();
    await join(id, code, key);
    const all = (await as(ADMIN, "credit_admin", null)).referrals;
    assert.equal(all.find((r) => r.id === id).purpose, key);
  }
});
test("members choose safe profile types but never staff roles", async (t) => {
  const { db, root, as } = await setup(t);
  await db.exec(
    await readFile(
      "supabase/migrations/202612240017_profile_types.sql",
      "utf8",
    ),
  );
  const held = async () =>
    (
      await root("select role from nc_roles where user_id=$1 order by role", [
        A,
      ])
    ).rows.map((r) => r.role);
  for (const { role } of profileTypes)
    assert.equal(await as(A, "set_profile_type", role, true), "ok");
  assert.deepEqual(await held(), [
    "MEMBER",
    "ORGANIZER",
    "RECRUITER",
    "SELLER",
  ]);
  for (const role of [
    "AGENT",
    "SALES",
    "MANAGER",
    "ADMIN",
    "SUPER_ADMIN",
    "MEMBER",
    null,
  ])
    for (const enabled of [true, false])
      await assert.rejects(
        as(A, "set_profile_type", role, enabled),
        /cannot be self-selected/,
      );
  // Turning it off yourself is reversible; an administrator's removal is not.
  await as(A, "set_profile_type", "SELLER", false);
  assert.equal(await as(A, "set_profile_type", "SELLER", true), "ok");
  await root("insert into nc_roles values($1,'SUPER_ADMIN')", [ADMIN]);
  await as(ADMIN, "assign_role", A, "SELLER", true);
  assert.equal(await as(A, "set_profile_type", "SELLER", true), "blocked");
  assert.ok(!(await held()).includes("SELLER"));
  await as(ADMIN, "assign_role", A, "SELLER", false);
  assert.equal(await as(A, "set_profile_type", "SELLER", true), "ok");
  await assert.rejects(
    as(A, "assign_role", A, "ADMIN", false),
    /Super admin required/,
  );
});
