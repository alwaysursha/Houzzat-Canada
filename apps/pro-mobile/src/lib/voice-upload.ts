/**
 * Multipart body for a voice note.
 * React Native's FormData adds filename*, which Node's form parser rejects.
 */

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function ascii(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length);
  for (let index = 0; index < value.length; index += 1) {
    bytes[index] = value.charCodeAt(index) & 0xff;
  }
  return bytes;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function voiceMultipart(input: {
  audio: Uint8Array;
  durationMs: number;
  uploadId: string;
  replyToMessageId?: string | null;
}): { bytes: Uint8Array; contentType: string } {
  const boundary = `HouzzatVoice${Date.now().toString(36)}`;
  const chunks: Uint8Array[] = [];
  chunks.push(
    ascii(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="file"; filename="note.m4a"\r\n' +
        "Content-Type: audio/mp4\r\n\r\n",
    ),
  );
  chunks.push(input.audio);
  const fields: Array<[string, string]> = [
    ["durationMs", String(Math.round(input.durationMs))],
    ["uploadId", input.uploadId],
  ];
  const reply = input.replyToMessageId?.trim();
  if (reply) fields.push(["replyToMessageId", reply]);
  let tail = "\r\n";
  for (const [name, value] of fields) {
    tail +=
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
      `${value}\r\n`;
  }
  tail += `--${boundary}--\r\n`;
  chunks.push(ascii(tail));
  return {
    bytes: concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}
