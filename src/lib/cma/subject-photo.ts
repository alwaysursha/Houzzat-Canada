/**
 * Subject photos stay on the CMA record.
 * JPEG APP1 (EXIF, including GPS and orientation) is removed before storage.
 * Keys are tenant-scoped and are never listing media.
 */

export const SUBJECT_PHOTO_MAX_BYTES = 8_000_000;
export const SUBJECT_PHOTO_MAX_COUNT = 12;

const ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export type SubjectPhotoRef = {
  id: string;
  objectKey: string;
  width: number;
  height: number;
  cover: boolean;
};

export function buildSubjectPhotoKey(input: {
  workspaceId: string;
  reportId: string;
  photoId: string;
}): string | null {
  if (!ID_RE.test(input.workspaceId) || !ID_RE.test(input.reportId) || !ID_RE.test(input.photoId)) {
    return null;
  }
  return `workspaces/${input.workspaceId}/cma/${input.reportId}/${input.photoId}.jpg`;
}

export function subjectPhotoKeyMatches(input: {
  objectKey: string;
  workspaceId: string;
  reportId: string;
  photoId: string;
}): boolean {
  const expected = buildSubjectPhotoKey(input);
  return expected != null && input.objectKey === expected;
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Drop JPEG APP1 segments. Returns null when the bytes are not a JPEG. */
export function stripJpegExif(bytes: Uint8Array): Uint8Array | null {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const chunks: Uint8Array[] = [bytes.subarray(0, 2)];
  let i = 2;
  while (i + 1 < bytes.byteLength) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1]!;
    if (marker === 0xd9) {
      chunks.push(bytes.subarray(i, i + 2));
      break;
    }
    if (marker === 0xda) {
      chunks.push(bytes.subarray(i));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.byteLength) return null;
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (length < 2 || i + 2 + length > bytes.byteLength) return null;
    if (marker !== 0xe1) chunks.push(bytes.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  const out = concat(chunks);
  if (out[0] !== 0xff || out[1] !== 0xd8) return null;
  return out;
}

export function prepareSubjectJpeg(bytes: Uint8Array):
  | { ok: true; bytes: Uint8Array }
  | { ok: false; message: string } {
  if (bytes.byteLength === 0 || bytes.byteLength > SUBJECT_PHOTO_MAX_BYTES) {
    return { ok: false, message: "Photo must be a JPEG under 8 MB." };
  }
  const stripped = stripJpegExif(bytes);
  if (!stripped) return { ok: false, message: "Photo must be a JPEG." };
  const probe = new TextDecoder().decode(stripped);
  if (probe.includes("Exif")) {
    return { ok: false, message: "Photo metadata could not be removed." };
  }
  return { ok: true, bytes: stripped };
}

export function orderSubjectPhotos(
  photos: SubjectPhotoRef[],
  orderedIds: string[],
  coverId: string,
): SubjectPhotoRef[] | null {
  if (orderedIds.length !== photos.length || orderedIds.length > SUBJECT_PHOTO_MAX_COUNT) {
    return null;
  }
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  if (new Set(orderedIds).size !== orderedIds.length) return null;
  if (!byId.has(coverId)) return null;
  const next: SubjectPhotoRef[] = [];
  for (const id of orderedIds) {
    const photo = byId.get(id);
    if (!photo) return null;
    next.push({ ...photo, cover: id === coverId });
  }
  return next;
}
