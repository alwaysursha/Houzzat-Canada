import assert from "node:assert/strict";
import { arrayBufferToBase64 } from "../src/lib/cma-pdf-bytes";

function decode(value: string): Buffer {
  return Buffer.from(value, "base64");
}

const small = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
const smallEncoded = arrayBufferToBase64(small.buffer);
assert.equal(decode(smallEncoded).toString("utf8"), "%PDF-1.4");

const large = new Uint8Array(40000);
large.set(small);
for (let index = small.length; index < large.length; index += 1) {
  large[index] = index % 251;
}
const encoded = arrayBufferToBase64(large.buffer);
assert.equal(encoded.includes(","), false);
const roundTrip = decode(encoded);
assert.equal(roundTrip.length, large.length);
assert.equal(roundTrip.subarray(0, 4).toString("utf8"), "%PDF");
assert.equal(Buffer.compare(roundTrip, Buffer.from(large)), 0);

console.log("cma-pdf-bytes-ok");
