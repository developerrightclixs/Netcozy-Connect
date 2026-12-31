import test from "node:test";
import assert from "node:assert/strict";
import { recipients } from "../src/features/prospects/recipients.mjs";
const emails = (text) => recipients(text).people.map((p) => p.email);
test("addresses separated the way an email box accepts them", () => {
  const all = ["a@example.org", "b@example.org", "c@example.org"];
  for (const separator of [",", ", ", ";", "\n", "\r\n", " ", " ,, ", ",\n"])
    assert.deepEqual(emails(all.join(separator) + separator), all);
  assert.deepEqual(recipients(" , ;\n"), {
    people: [],
    invalid: [],
    repeated: 0,
  });
});
test("names, including a comma inside quotes", () => {
  assert.deepEqual(
    recipients(
      '"Doe, Jane" <Jane@Example.org>, Ben Lee <ben@example.org>, c.d@example.org',
    ).people,
    [
      { name: "Doe, Jane", email: "jane@example.org" },
      { name: "Ben Lee", email: "ben@example.org" },
      { name: "c.d", email: "c.d@example.org" },
    ],
  );
});
test("repeated and wrong addresses are reported, not sent", () => {
  const result = recipients(
    "a@example.org, A@example.org, nobody, x@, Ann <ann>, a@b@example.org",
  );
  assert.deepEqual(
    result.people.map((p) => p.email),
    ["a@example.org"],
  );
  assert.equal(result.repeated, 1);
  assert.deepEqual(result.invalid, [
    "nobody",
    "x@",
    "Ann <ann>",
    "a@b@example.org",
  ]);
});
