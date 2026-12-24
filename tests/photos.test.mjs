import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
const bucket = "netcozy-listing-photos";
test("listing photos stay private until reviewed and cannot be swapped", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile(
      "supabase/migrations/202612240023_listing_photos.sql",
      "utf8",
    ),
  );
  const [seller, buyer] = [randomUUID(), randomUUID()];
  for (const id of [seller, buyer])
    await db.query("insert into auth.users(id,email) values($1::uuid,$1)", [
      id,
    ]);
  await db.query("insert into nc_roles values($1,'SELLER')", [seller]);
  const listing = randomUUID();
  await db.query(
    "insert into nc_market_listings(id,owner_id,module,title,region,summary,facts,status) values($1,$2,'YACHT','Yacht','Florida','A yacht for the test.','{}','PUBLISHED')",
    [listing, seller],
  );
  const root = async (sql, args) => {
    await db.exec("reset role");
    return (await db.query(sql, args)).rows;
  };
  const as = async (user, sql, args) => {
    await root("select set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec("set role authenticated");
    return (await db.query(sql, args)).rows;
  };
  const act = async (user, input) =>
    (
      await as(user, "select nc_market_photo($1) as r", [JSON.stringify(input)])
    )[0].r;
  const store = (user, key, size = 100, type = "image/jpeg") =>
    as(
      user,
      "insert into storage.objects(bucket_id,name,owner_id,metadata) values($1,$2,$3,$4)",
      [bucket, key, user, JSON.stringify({ mimetype: type, size })],
    );
  const list = async (user) =>
    (
      await as(user, "select nc_market_photo_list($1) as r", [
        JSON.stringify([listing]),
      ])
    )[0].r.map((p) => p.id);
  const files = async (user) =>
    (
      await as(user, "select name from storage.objects where bucket_id=$1", [
        bucket,
      ])
    ).length;
  const status = async () =>
    (
      await root("select status,revision from nc_market_listings where id=$1", [
        listing,
      ])
    )[0];
  const publish = () =>
    root("update nc_market_listings set status='PUBLISHED' where id=$1", [
      listing,
    ]);
  const register = { action: "register", listing_id: listing, byte_size: 100 };
  await assert.rejects(act(buyer, register), /ownership required/);
  await assert.rejects(act(null, register), /Authentication required/);
  await assert.rejects(act(seller, { ...register, byte_size: 3e6 }), /check/);
  // Files need a matching record: right owner, path, size and type.
  await assert.rejects(store(seller, seller + "/other.jpg"), /row-level/);
  const first = await act(seller, register);
  await assert.rejects(store(buyer, first.object_key), /row-level/);
  const complete = { action: "complete", id: first.id };
  await assert.rejects(act(seller, complete), /uploaded photo required/);
  assert.deepEqual(await status(), { status: "PUBLISHED", revision: 1 });
  await store(seller, first.object_key);
  await act(seller, complete);
  // A new photo takes the listing back to draft, once.
  assert.deepEqual(await status(), { status: "DRAFT", revision: 2 });
  const second = await act(seller, register);
  await store(seller, second.object_key);
  await act(seller, { action: "complete", id: second.id });
  assert.deepEqual(await status(), { status: "DRAFT", revision: 2 });
  assert.deepEqual(await list(buyer), []);
  assert.equal(await files(buyer), 0);
  await publish();
  assert.deepEqual(await list(buyer), [first.id, second.id]);
  assert.equal(await files(buyer), 2);
  // Only the owner manages photos; a new cover needs no new review.
  for (const action of ["cover", "remove"])
    await assert.rejects(act(buyer, { action, id: first.id }), /Owned photo/);
  await act(seller, { action: "cover", id: second.id });
  assert.deepEqual(await list(buyer), [second.id, first.id]);
  assert.equal((await status()).status, "PUBLISHED");
  // The approved file cannot be deleted and replaced while it is in use.
  const erase = (user, key) =>
    as(user, "delete from storage.objects where name=$1 returning id", [key]);
  assert.equal((await erase(seller, second.object_key)).length, 0);
  await act(seller, { action: "remove", id: second.id });
  assert.equal((await erase(buyer, second.object_key)).length, 0);
  assert.equal((await erase(seller, second.object_key)).length, 1);
  await assert.rejects(store(seller, second.object_key), /row-level/);
  for (let i = 0; i < 7; i++) await act(seller, register);
  await assert.rejects(act(seller, register), /Photo limit/);
  await root("update nc_market_listings set status='ARCHIVED' where id=$1", [
    listing,
  ]);
  await assert.rejects(act(seller, register), /cannot have photos/);
  await assert.rejects(
    as(seller, "update nc_market_photos set status='READY'"),
    /permission denied/,
  );
});
