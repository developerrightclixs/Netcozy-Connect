import test from "node:test";
import assert from "node:assert/strict";
import { sendInvitation } from "../src/features/prospects/mail.mjs";
const input = {
  from: "sender@example.org",
  password: "mock pass",
  to: "person@example.org",
  origin: "https://example.org",
};
test("Gmail invitation uses TLS and a single recipient", async () => {
  await sendInvitation(input, (options) => {
    assert.equal(options.host, "smtp.gmail.com");
    assert.equal(options.secure, true);
    assert.equal(options.auth.pass, "mockpass");
    return {
      sendMail: async (message) => {
        assert.deepEqual(message.to, [input.to]);
        assert.equal(message.from.address, input.from);
        assert.ok(message.text.includes(input.origin + "/signup"));
        assert.ok(!JSON.stringify(message).includes("mockpass"));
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
