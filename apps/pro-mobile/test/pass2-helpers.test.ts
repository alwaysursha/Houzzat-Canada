import assert from "node:assert/strict";
import { listingLinkMessage, messagesMatchingQuery } from "../src/lib/chat-composer";
import { escapePrintHtml } from "../src/lib/lead-list-paging";
import { forgotPasswordRequest, resetPasswordRequest } from "../src/lib/password-recovery";

assert.equal(escapePrintHtml(`A & B <c>`), "A &amp; B &lt;c&gt;");
assert.equal(messagesMatchingQuery([{ body: "Hello 😀" }, { body: "No" }], "😀").length, 1);
assert.match(listingLinkMessage({ address: "10 King", url: "https://example.com/listing/x" }), /Link only/);
const forgot = forgotPasswordRequest("agent@example.com");
assert.equal(forgot.url, "https://app.houzzatpro.com/api/auth/forgot-password");
assert.deepEqual(forgot.body, { email: "agent@example.com" });
const reset = resetPasswordRequest({ token: "token-value", password: "new-password" });
assert.equal(reset.url, "https://app.houzzatpro.com/api/auth/reset-password");
assert.equal(reset.body.token, "token-value");
console.log("pass2-helpers-ok");
