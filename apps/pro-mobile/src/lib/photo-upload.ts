/**
 * Multipart body for a profile photo.
 * React Native's FormData adds filename*, which Node's form parser rejects.
 */

import { MOBILE_V2_API_BASE_URL } from "../types/api";
import { base64ToBytes } from "./voice-upload";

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

export function photoMultipart(input: {
  bytes: Uint8Array;
  mimeType: string;
}): { bytes: Uint8Array; contentType: string } {
  const mime = input.mimeType.startsWith("image/") ? input.mimeType : "image/jpeg";
  const boundary = `HouzzatPhoto${Date.now().toString(36)}`;
  const head =
    `--${boundary}\r\n` +
    'Content-Disposition: form-data; name="file"; filename="portrait.jpg"\r\n' +
    `Content-Type: ${mime}\r\n\r\n`;
  const tail = `\r\n--${boundary}--\r\n`;
  return {
    bytes: concat([ascii(head), input.bytes, ascii(tail)]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

export function photoBytesFromBase64(value: string): Uint8Array {
  return base64ToBytes(value);
}

type UploadRequest = {
  upload: {
    onprogress:
      | ((event: { lengthComputable: boolean; loaded: number; total: number }) => void)
      | null;
  };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
  timeout: number;
  status: number;
  responseText: string;
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body: ArrayBuffer): void;
};

function openUploadRequest(): UploadRequest {
  const ctor = (globalThis as { XMLHttpRequest?: new () => UploadRequest }).XMLHttpRequest;
  if (!ctor) throw new Error("Photo upload is not available.");
  return new ctor();
}

export function uploadProfilePhoto(input: {
  bytes: Uint8Array;
  token: string;
  workspaceId: string;
  onProgress: (fraction: number) => void;
}): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const packed = photoMultipart({ bytes: input.bytes, mimeType: "image/jpeg" });
  const body = packed.bytes.buffer.slice(
    packed.bytes.byteOffset,
    packed.bytes.byteOffset + packed.bytes.byteLength,
  ) as ArrayBuffer;
  return new Promise((resolve) => {
    const request = openUploadRequest();
    request.timeout = 30000;
    request.open("POST", `${MOBILE_V2_API_BASE_URL}/profile/photo`);
    request.setRequestHeader("Accept", "application/json");
    request.setRequestHeader("Content-Type", packed.contentType);
    request.setRequestHeader("Authorization", `Bearer ${input.token}`);
    request.setRequestHeader("x-workspace-id", input.workspaceId);
    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      input.onProgress(Math.max(0, Math.min(1, event.loaded / event.total)));
    };
    request.onload = () => {
      let payload: { ok?: boolean; message?: string; data?: { agentProfilePhotoUrl?: string | null } } = {};
      try {
        payload = JSON.parse(request.responseText) as typeof payload;
      } catch {
        resolve({ ok: false, message: "Couldn’t save the photo." });
        return;
      }
      const url = payload.data?.agentProfilePhotoUrl;
      if (request.status >= 200 && request.status < 300 && payload.ok !== false && typeof url === "string" && url) {
        input.onProgress(1);
        resolve({ ok: true, url });
        return;
      }
      resolve({
        ok: false,
        message: typeof payload.message === "string" && payload.message.trim()
          ? payload.message.trim()
          : "Couldn’t save the photo.",
      });
    };
    request.onerror = () => resolve({ ok: false, message: "Couldn’t upload the photo." });
    request.ontimeout = () => resolve({ ok: false, message: "The upload took too long." });
    request.send(body);
  });
}
