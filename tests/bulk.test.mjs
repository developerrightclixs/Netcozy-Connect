import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
import {
  bulkTemplate,
  decodeCsv,
  readListings,
} from "../src/features/modules/bulk.ts";
import {
  listingsImportSchema,
  marketModules,
} from "../src/features/modules/domain.ts";
const head =
  "title,region,description,offer,property_type,bedrooms,area_sqm,price,currency\n";
const good =
  "Marina flat,Dubai,A bright flat by the sea.,rent,apartment,2,85.5";
const read = (text) => readListings("PROPERTY", text);
test("every sample file works once the example is replaced", () => {
  for (const kind of marketModules) {
    const sample = bulkTemplate(kind);
    assert.match(readListings(kind, sample)[0].problems[0], /Delete this row/);
    const [row] = readListings(
      kind,
      sample.replace("EXAMPLE - delete this row", "My listing"),
    );
    assert.deepEqual(row.problems, [], kind);
    assert.ok(listingsImportSchema.safeParse([row.listing]).success, kind);
  }
});
test("files are read the way spreadsheets write them", () => {
  const [row] = read(head + good + ',"1,250,000.50",eur\n');
  assert.deepEqual(row.problems, []);
  assert.equal(row.listing.price_minor, 125000050);
  assert.equal(row.listing.currency, "EUR");
  assert.equal(row.listing.facts.offer, "RENT");
  const [plain] = read(head + good + ",,\n");
  assert.equal(plain.listing.price_minor, null);
  assert.equal(plain.listing.currency, "USD");
  // Semicolons separate columns in many countries; 1,500 is then unclear.
  const semi = read((head + good + ",1500,USD\n").replaceAll(",", ";"));
  assert.deepEqual(semi[0].problems, []);
  const unclear = read(
    (head + good + ",PRICE,USD\n")
      .replaceAll(",", ";")
      .replace("PRICE", "1,500"),
  );
  assert.match(unclear[0].problems[0], /price must be/);
  // Row numbers match the spreadsheet, also after an empty row.
  assert.equal(read(head + ",,,,,,,,\n" + good + ",1,USD\n")[0].line, 3);
  assert.equal(decodeCsv(new TextEncoder().encode("Málaga")), "Málaga");
  assert.equal(decodeCsv(new Uint8Array([77, 0xe1, 108])), "Mál");
  assert.throws(() => decodeCsv(new Uint8Array([80, 75, 3, 4])), /Excel file/);
});
test("mistakes are explained for each row", () => {
  const [bad] = read(head + "Hi,Dubai,Short,LEASE,HOUSE,two,85,cheap,YEN\n");
  for (const column of [
    "title",
    "description",
    "offer",
    "bedrooms",
    "price",
    "currency",
  ])
    assert.ok(
      bad.problems.some((p) => p.startsWith(column + " must be")),
      column,
    );
  assert.equal(bad.problems.length, 6);
  assert.match(bad.problems.join(" "), /offer must be SALE or RENT\./);
  assert.match(
    read(head + good + ",1,USD,extra\n")[0].problems[0],
    /more values/,
  );
  assert.throws(() => read("title,region\nA,B\n"), /columns are missing/);
  assert.throws(
    () => read(head.trim() + ",colour\n" + good + ",1,USD,red\n"),
    /Remove these columns: colour/,
  );
  assert.throws(() => read(head), /no listings/);
  assert.throws(
    () => read(head + (good + ",1,USD\n").repeat(101)),
    /at most 100/,
  );
  assert.equal(read(head + (good + ",1,USD\n").repeat(100)).length, 100);
});
test("an import saves every draft or none, and is safe to repeat", async (t) => {
  const db = await database();
  t.after(() => db.close());
  await db.exec(
    await readFile(
      "supabase/migrations/202612250024_bulk_listings.sql",
      "utf8",
    ),
  );
  const [seller, other] = [randomUUID(), randomUUID()];
  for (const id of [seller, other])
    await db.query("insert into auth.users(id,email) values($1::uuid,$1)", [
      id,
    ]);
  await db.query("insert into nc_roles values($1,'SELLER')", [seller]);
  const send = async (user, listings) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
    await db.exec("set role authenticated");
    return (
      await db.query("select nc_import_market_listings($1) as r", [
        JSON.stringify(listings),
      ])
    ).rows[0].r;
  };
  const stored = async () => {
    await db.exec("reset role");
    return (
      await db.query(
        "select owner_id,status,is_demo from nc_market_listings where owner_id=any($1)",
        [[seller, other]],
      )
    ).rows;
  };
  const item = read(head + good + ",2500,USD\n")[0].listing;
  const second = { ...item, title: "Second flat" };
  await assert.rejects(send(other, [item]), /role required/);
  await assert.rejects(
    send(seller, [item, { ...second, facts: { offer: "SALE" } }]),
  );
  await assert.rejects(send(seller, []), /1 to 100/);
  await assert.rejects(send(seller, Array(101).fill(item)), /1 to 100/);
  await assert.rejects(
    send(seller, [{ ...item, module: "EVENT" }]),
    /Only new/,
  );
  await assert.rejects(
    send(seller, [{ ...item, id: randomUUID() }]),
    /Only new/,
  );
  assert.equal((await stored()).length, 0);
  // Identical items in one file are kept; sending the file again adds nothing.
  assert.deepEqual(await send(seller, [item, item, second]), {
    created: 3,
    skipped: 0,
  });
  assert.deepEqual(
    await send(seller, [item, second, { ...item, title: "Third flat" }]),
    { created: 1, skipped: 2 },
  );
  const rows = await stored();
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.status === "DRAFT" && !r.is_demo));
});
