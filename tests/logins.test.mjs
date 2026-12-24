import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
import { deviceName } from "../src/features/auth/device.ts";
test("login history records each session once and stays private", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile(
      "supabase/migrations/202612240018_login_history.sql",
      "utf8",
    ),
  );
  const [a, b, admin] = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of [a, b, admin])
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1::uuid,$1||'@example.test',now())",
      [id],
    );
  await db.query("insert into nc_roles values($1,'ADMIN')", [admin]);
  const as = async (user, session, sql, args = []) => {
    await db.exec("reset role");
    await db.query(
      "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [user ?? "", JSON.stringify(session ? { session_id: session } : {})],
    );
    await db.exec("set role authenticated");
    return (await db.query(sql, args)).rows[0]?.r;
  };
  const record = (user, session, method = "PASSWORD", agent = "Test") =>
    as(user, session, "select nc_record_login($1,$2) as r", [method, agent]);
  const history = (user, session, everyone = false) =>
    as(user, session, "select nc_login_history($1) as r", [everyone]);
  const [a1, a2, b1] = [randomUUID(), randomUUID(), randomUUID()];
  await record(a, a1);
  await record(a, a1, "LINKEDIN");
  await record(a, a2, "PASSWORD_RESET", "x".repeat(900));
  await record(b, b1);
  // Someone else's session cannot be claimed or overwritten.
  await record(b, a1, "LINKEDIN");
  const mine = await history(a, a2);
  assert.equal(mine.length, 2);
  assert.equal(mine.find((l) => l.id === a1).method, "PASSWORD");
  assert.equal(mine.find((l) => l.id === a2).device.length, 300);
  assert.deepEqual(
    mine.filter((l) => l.current).map((l) => l.id),
    [a2],
  );
  assert.deepEqual(
    (await history(b, b1)).map((l) => l.id),
    [b1],
  );
  assert.equal((await history(admin, null, true)).length, 3);
  await assert.rejects(history(a, a1, true), /Administrator required/);
  await assert.rejects(record(a, null), /Authentication required/);
  await assert.rejects(record(null, a1), /Authentication required/);
  await assert.rejects(history(null, a1), /Authentication required/);
  await assert.rejects(record(a, randomUUID(), "MADE_UP"), /check constraint/);
  await assert.rejects(
    as(a, a1, "select * from nc_private.login_events"),
    /permission denied/,
  );
});
test("device names are readable", () => {
  const win = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ";
  assert.equal(
    deviceName(win + "Chrome/143.0 Safari/537.36"),
    "Chrome on Windows",
  );
  assert.equal(
    deviceName(win + "Chrome/143.0 Safari/537.36 Edg/143.0"),
    "Edge on Windows",
  );
  assert.equal(
    deviceName(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1 Version/18.0 Mobile/15E148 Safari/604.1",
    ),
    "Safari on iPhone",
  );
  assert.equal(deviceName(""), "Unknown device");
});
