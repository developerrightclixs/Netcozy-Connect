import test from "node:test";
import assert from "node:assert/strict";
import { mailHost, sendInvitation } from "../src/features/prospects/mail.mjs";
const input = {
  from: "info@netcozyconnect.com",
  password: "mock pass",
  to: "person@example.org",
  origin: "https://example.org",
};
test("Netcozy invitation uses TLS and a single recipient", async () => {
  await sendInvitation(input, (options) => {
    assert.equal(options.host, "mail.privateemail.com");
    assert.equal(options.secure, true);
    assert.equal(options.auth.pass, "mock pass");
    return {
      sendMail: async (message) => {
        assert.deepEqual(message.to, [input.to]);
        assert.equal(message.from.address, input.from);
        assert.ok(message.text.includes(input.origin + "/signup"));
        assert.ok(!JSON.stringify(message).includes("mock pass"));
        return { accepted: [input.to] };
      },
    };
  });
});
test("unaccepted mail cannot be marked sent", async () => {
  await assert.rejects(
    sendInvitation(input, () => ({ sendMail: async () => ({ accepted: [] }) })),
    /not accepted/,
  );
});
test("only Netcozy addresses can send", async () => {
  assert.equal(mailHost("Info@NetcozyConnect.com"), "mail.privateemail.com");
  assert.equal(mailHost("info@netcozy.com"), "smtp.hostinger.com");
  for (const from of [
    undefined,
    "",
    "a@gmail.com",
    "a@netcozy.com.evil.test",
    "a@b@netcozy.com",
    "a@constructor",
  ])
    assert.equal(mailHost(from), null);
  await assert.rejects(
    sendInvitation({ ...input, from: "a@gmail.com" }, () => {
      throw new Error("must not connect");
    }),
    /Netcozy address/,
  );
});
