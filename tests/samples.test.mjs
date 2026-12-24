import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
test("sample records are hidden without touching members' own records", async (t) => {
  const db = await database();
  t.after(() => db.close());
  const rows = async (sql) => (await db.query(sql)).rows;
  const listings = await rows("select status from nc_market_listings");
  assert.equal(listings.length, 6);
  assert.ok(listings.every((l) => l.status === "ARCHIVED"));
  const people = await rows("select discoverable from nc_talent_candidates");
  assert.equal(people.length, 3);
  assert.ok(people.every((p) => !p.discoverable));
  // A member's own published demo listing survives running it again.
  const owner = randomUUID();
  await db.query("insert into auth.users(id,email) values($1,'o@x.test')", [
    owner,
  ]);
  await db.query(
    "insert into nc_market_listings(owner_id,module,title,region,summary,facts,is_demo,status) values($1,'VEHICLE','Own demo car','Texas','A member created this.','{}',true,'PUBLISHED')",
    [owner],
  );
  await db.exec(
    await readFile("supabase/migrations/202612240020_hide_samples.sql", "utf8"),
  );
  assert.deepEqual(
    await rows("select title from nc_market_listings where status='PUBLISHED'"),
    [{ title: "Own demo car" }],
  );
});
