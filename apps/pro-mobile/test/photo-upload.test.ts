import assert from "node:assert/strict";
import test from "node:test";
import { photoMultipart } from "../src/lib/photo-upload";

test("photo multipart parses without filename*", async () => {
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  const packed = photoMultipart({ bytes, mimeType: "image/jpeg" });
  const response = new Request("https://example.com/upload", {
    method: "POST",
    headers: { "content-type": packed.contentType },
    body: packed.bytes,
  });
  const form = await response.formData();
  const file = form.get("file");
  assert.equal(file instanceof File, true);
  assert.equal(file instanceof File ? file.type : "", "image/jpeg");
  assert.equal(file instanceof File ? file.size : 0, bytes.length);
  assert.equal(packed.contentType.includes("filename*="), false);
});
