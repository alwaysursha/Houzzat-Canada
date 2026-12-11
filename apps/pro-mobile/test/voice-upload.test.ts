import assert from "node:assert/strict";
import test from "node:test";
import { voiceMultipart } from "../src/lib/voice-upload";

test("voice multipart parses without filename*", async () => {
  const audio = Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 77, 52, 65, 32]);
  const packed = voiceMultipart({
    audio,
    durationMs: 5000,
    uploadId: "vn12345678",
    replyToMessageId: "reply-1",
  });
  const response = new Request("https://example.com/upload", {
    method: "POST",
    headers: { "content-type": packed.contentType },
    body: packed.bytes,
  });
  const form = await response.formData();
  const file = form.get("file");
  assert.equal(file instanceof File, true);
  assert.equal(file instanceof File ? file.type : "", "audio/mp4");
  assert.equal(file instanceof File ? file.size : 0, audio.length);
  assert.equal(form.get("durationMs"), "5000");
  assert.equal(form.get("uploadId"), "vn12345678");
  assert.equal(form.get("replyToMessageId"), "reply-1");
  assert.equal(packed.contentType.includes("filename*="), false);
});
