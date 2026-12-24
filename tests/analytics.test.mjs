import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
import { axisTop, dayLabel } from "../src/features/analytics/domain.ts";
test("analytics counts the right days and keeps members apart", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile("supabase/migrations/202612240021_analytics.sql", "utf8"),
  );
  const [a, b, c, admin] = Array.from({ length: 4 }, () => randomUUID());
  for (const id of [a, b, c, admin])
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$1||'@example.test',now())",
      [id],
    );
  // Someone who never confirmed their email is not counted as a member.
  await db.query("insert into auth.users(id,email) values($1,'x@x.test')", [
    randomUUID(),
  ]);
  await db.query("insert into nc_roles values($1,'ADMIN')", [admin]);
  const mine = randomUUID(),
    theirs = randomUUID();
  for (const [id, owner] of [
    [mine, a],
    [theirs, b],
  ])
    await db.query(
      "insert into nc_market_listings(id,owner_id,module,title,region,summary,facts,status) values($1,$2,'VEHICLE','Some car','Texas','A car for the test.','{}','PUBLISHED')",
      [id, owner],
    );
  // "ago" is measured from the start of the current UTC day, to test the edges.
  const at =
    "(date_trunc('day',now() at time zone 'utc') at time zone 'utc')-$1::interval";
  const inquiry = (ago, listing, owner, sender) =>
    db.query(
      `insert into nc_market_inquiries(listing_id,owner_id,sender_id,listing_revision,message,created_at) values($2,$3,$4,1,'Tell me more please',${at})`,
      [ago, listing, owner, sender],
    );
  await inquiry("0", mine, a, b);
  await inquiry("6 days", mine, a, c);
  await inquiry("6 days 1 second", mine, a, admin);
  await inquiry("0", theirs, b, c);
  await db.query(
    `insert into nc_private.referrals(referred_id,referrer_id,purpose,created_at,rewarded_at) values($2,$3,'yachts',${at},now())`,
    ["1 day", b, a],
  );
  const link = randomUUID();
  await db.query(
    "insert into nc_private.partner_links(id,owner_id,listing_id,title,category,url) values($1,$2,$3,'Tickets','TICKETS','https://example.org/')",
    [link, a, mine],
  );
  await db.query(
    "insert into nc_private.partner_clicks(link_id,user_id) values($1,$2),($1,$3)",
    [link, b, c],
  );
  await db.query(
    "insert into nc_private.login_events(session_id,user_id,method,device) values(gen_random_uuid(),$1,'PASSWORD','')",
    [b],
  );
  const get = async (user, days = 7, everyone = false) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec("set role authenticated");
    return (await db.query("select nc_analytics($1,$2) as r", [days, everyone]))
      .rows[0].r;
  };
  const own = await get(a);
  assert.deepEqual(Object.keys(own.series).sort(), [
    "referrals",
    "responses",
    "visits",
  ]);
  assert.deepEqual(own.series.responses, {
    daily: [1, 0, 0, 0, 0, 0, 1],
    previous: 1,
  });
  assert.deepEqual(own.series.referrals.daily, [0, 0, 0, 0, 0, 1, 0]);
  assert.equal(own.series.visits.daily[6], 2);
  assert.deepEqual(own.totals, { published: 1, joined: 1, completed: 1 });
  assert.equal(own.referrers, null);
  assert.deepEqual(own.purposes, [
    { purpose: "yachts", people: 1, completed: 1 },
  ]);
  assert.deepEqual(
    own.listings.map((l) => [l.id, l.responses, l.visits, l.owner]),
    [[mine, 2, 2, null]],
  );
  // Another member sees none of this, and people with nothing see zeros.
  const other = await get(b, 30);
  assert.equal(other.series.responses.daily.length, 30);
  assert.equal(other.series.responses.daily.at(-1), 1);
  assert.equal(other.series.visits.daily.at(-1), 0);
  assert.deepEqual(
    other.listings.map((l) => l.id),
    [theirs],
  );
  const empty = await get(c, 90);
  assert.deepEqual([empty.listings, empty.purposes], [[], []]);
  const all = await get(admin, 7, true);
  assert.equal(all.totals.members, 4);
  assert.equal(all.totals.published, 2);
  assert.equal(all.series.signups.daily.at(-1), 4);
  assert.equal(all.series.signins.daily.at(-1), 1);
  assert.equal(all.series.listings.daily.at(-1), 2);
  assert.deepEqual(all.series.responses, {
    daily: [1, 0, 0, 0, 0, 0, 2],
    previous: 1,
  });
  assert.deepEqual(
    all.referrers.map((r) => [r.id, r.people]),
    [[a, 1]],
  );
  await assert.rejects(get(a, 7, true), /Administrator required/);
  await assert.rejects(get(a, 8), /Unsupported period/);
  await assert.rejects(get(null), /Authentication required/);
});
test("chart helpers", () => {
  assert.equal(dayLabel("2026-12-30", 2), "Jan 1");
  assert.deepEqual(
    [[0], [3], [5], [11], [100], [201]].map(axisTop),
    [4, 4, 5, 20, 100, 500],
  );
});
