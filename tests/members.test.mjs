import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
test("only administrators see members and request password resets", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile(
      "supabase/migrations/202612240019_members_online.sql",
      "utf8",
    ),
  );
  const [a, b, admin, pending] = Array.from({ length: 4 }, () => randomUUID());
  for (const [id, email, confirmed] of [
    [a, "ann@example.test", true],
    [b, "ben_x@example.test", true],
    [admin, "ada@example.test", true],
    [pending, "pending@example.test", false],
  ])
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,case when $3::boolean then now() end,$4)",
      [id, email, confirmed, JSON.stringify({ display_name: "Name " + email })],
    );
  await db.query("insert into nc_roles values($1,'ADMIN')", [admin]);
  const as = async (user, sql, args = []) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec("set role authenticated");
    return (await db.query(sql, args)).rows[0]?.r;
  };
  const touch = (user, here = true) =>
    as(user, "select nc_touch_presence($1) as r", [here]);
  const members = (user, search = "") =>
    as(user, "select nc_members($1) as r", [search]);
  const reset = (user, subject) =>
    as(user, "select nc_request_password_reset($1) as r", [subject]);
  const age = async (user, seconds) => {
    await db.exec("reset role");
    await db.query(
      "update nc_private.presence set last_seen_at=now()-make_interval(secs=>$2) where user_id=$1",
      [user, seconds],
    );
  };
  await touch(a);
  await touch(b);
  let list = await members(admin);
  assert.deepEqual([list.online, list.total, list.found], [2, 3, 3]);
  assert.deepEqual(
    list.members.map((m) => m.online),
    [true, true, false],
  );
  assert.equal(list.members[2].last_seen_at, null);
  // Closing the page ends "online" after a while; signing out ends it at once.
  await age(a, 200);
  await touch(b, false);
  assert.equal((await members(admin)).online, 0);
  await touch(a);
  await touch(b);
  assert.equal((await members(admin)).online, 2);
  // Search is literal, ignores case and keeps the overall counts.
  list = await members(admin, " BEN_ ");
  assert.deepEqual(
    list.members.map((m) => m.id),
    [b],
  );
  assert.deepEqual([list.total, list.found], [3, 1]);
  assert.equal((await members(admin, "%")).found, 0);
  assert.equal(await reset(admin, a), "ann@example.test");
  const audit = await as(
    admin,
    "select to_jsonb(x) as r from nc_audit x where action='RESET_REQUESTED'",
  );
  assert.deepEqual(
    [audit.actor_id, audit.entity, audit.entity_id],
    [admin, "nc_password", a],
  );
  await assert.rejects(reset(admin, pending), /Member not found/);
  await assert.rejects(reset(admin, randomUUID()), /Member not found/);
  for (const user of [a, null]) {
    const expected = user
      ? /Administrator required/
      : /Authentication required/;
    await assert.rejects(members(user), expected);
    await assert.rejects(reset(user, b), expected);
  }
  await assert.rejects(touch(null), /Authentication required/);
  await assert.rejects(
    as(a, "select * from nc_private.presence"),
    /permission denied/,
  );
});
