import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { database } from "./fixtures/database.mjs";
import { listingSchema } from "../src/features/modules/domain.ts";
const facts = {
  offer: "RENT",
  property_type: "APARTMENT",
  bedrooms: 2,
  area_sqm: 85.5,
};
const listing = {
  module: "PROPERTY",
  title: "Two bedroom flat",
  region: "Dubai, UAE",
  summary: "A bright flat close to the marina.",
  facts,
  price_minor: 900000,
  currency: "USD",
  is_demo: false,
  agent_id: null,
};
const wrong = [
  { offer: "CHARTER" },
  { property_type: "CASTLE" },
  { bedrooms: -1 },
  { bedrooms: 1.5 },
  { area_sqm: 0 },
  { bedrooms: "2" },
];
test("real estate listings need a seller, a review and permission to contact", async (t) => {
  const db = await database();
  t.after(() => db.close());
  // Running the migration again must be harmless.
  await db.exec(
    await readFile(
      "supabase/migrations/202612240022_real_estate_listings.sql",
      "utf8",
    ),
  );
  const [seller, buyer, admin] = Array.from({ length: 3 }, () => randomUUID());
  for (const id of [seller, buyer, admin])
    await db.query("insert into auth.users(id,email) values($1::uuid,$1)", [
      id,
    ]);
  await db.query("insert into nc_roles values($1,'ADMIN')", [admin]);
  const as = async (user, sql, args) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
    await db.exec("set role authenticated");
    return (await db.query(sql, args)).rows;
  };
  const call = async (user, fn, input) =>
    (await as(user, `select nc_${fn}($1) as r`, [JSON.stringify(input)]))[0].r;
  const seen = async (user, id) =>
    (await as(user, "select id from nc_market_listings where id=$1", [id]))
      .length;
  await assert.rejects(
    call(seller, "save_market_listing", listing),
    /role required/,
  );
  await db.exec("reset role");
  await db.query("insert into nc_roles values($1,'SELLER')", [seller]);
  for (const change of wrong)
    await assert.rejects(
      call(seller, "save_market_listing", {
        ...listing,
        facts: { ...facts, ...change },
      }),
      undefined,
      JSON.stringify(change),
    );
  const { id } = await call(seller, "save_market_listing", listing);
  const inquiry = {
    listing_id: id,
    message: "Is this flat still available?",
    attested: true,
  };
  await as(
    buyer,
    "insert into nc_consents(owner_id,purpose,channel,granted) values($1,'matching','platform',true)",
    [buyer],
  );
  assert.equal(await seen(buyer, id), 0);
  await assert.rejects(call(buyer, "market_inquiry", inquiry));
  await call(seller, "market_listing_action", { id, action: "submit" });
  const review = {
    id,
    action: "review",
    decision: "PUBLISHED",
    note: "Checked the description",
    acknowledge: true,
  };
  await assert.rejects(call(seller, "market_listing_action", review));
  await call(admin, "market_listing_action", review);
  assert.equal(await seen(buyer, id), 1);
  await assert.rejects(call(seller, "market_inquiry", inquiry));
  await call(buyer, "market_inquiry", inquiry);
  await assert.rejects(call(buyer, "market_inquiry", inquiry), /unique/);
  const [received] = await as(seller, "select * from nc_market_inquiries");
  assert.equal(received.message, inquiry.message);
  await call(seller, "market_inquiry_action", {
    id: received.id,
    status: "ACCEPTED",
  });
  // Yachts work without an agent, from draft to accepted inquiry.
  const yacht = {
    ...listing,
    module: "YACHT",
    title: "Yacht without agent",
    facts: { length_m: 20, year: 2020, guests: 8, offer: "SALE" },
  };
  const own = await call(seller, "save_market_listing", yacht);
  await call(seller, "market_listing_action", { id: own.id, action: "submit" });
  assert.equal(await seen(buyer, own.id), 0);
  await call(admin, "market_listing_action", { ...review, id: own.id });
  assert.equal(await seen(buyer, own.id), 1);
  const asked = await call(buyer, "market_inquiry", {
    ...inquiry,
    listing_id: own.id,
  });
  await call(seller, "market_inquiry_action", {
    id: asked.id,
    status: "ACCEPTED",
  });
  // Only a real, active agent can be chosen.
  await assert.rejects(
    call(seller, "save_market_listing", { ...yacht, agent_id: buyer }),
    /authorized agent/,
  );
  // The other categories keep their own rules.
  await assert.rejects(
    call(seller, "save_market_listing", { ...listing, module: "YACHT" }),
    /module facts|module field/,
  );
});
test("real estate facts are checked before saving", () => {
  assert.ok(listingSchema.safeParse(listing).success);
  for (const change of wrong)
    assert.equal(
      listingSchema.safeParse({ ...listing, facts: { ...facts, ...change } })
        .success,
      false,
    );
});
