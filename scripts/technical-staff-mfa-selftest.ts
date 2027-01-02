/**
 * Technical Staff MFA / TOTP interoperability selftest.
 * Uses independent RFC 6238 test vectors. Does not enroll production staff.
 * Run: pnpm technical-staff-mfa:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  decodeBase32,
  encodeBase32,
  isLegacyHexTotpSecret,
  matchTotpCounter,
  technicalTotpOtpauthUri,
  verifyTotp,
} from "../src/lib/technical-support/crypto";
import {
  parseMfaSecretPayload,
  serializeMfaSecretPayload,
  totpCounterIsReplay,
} from "../src/lib/technical-support/mfa-state";
import { technicalMfaQrSvg } from "../src/lib/technical-support/qr-svg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

/** RFC 6238 Appendix B seed: ASCII "12345678901234567890". */
const RFC_SECRET_ASCII = "12345678901234567890";
const RFC_SECRET_BASE32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const RFC_SECRET_HEX = "3132333435363738393031323334353637383930";

/**
 * RFC 6238 SHA-1 8-digit vectors, reduced to the standard 6-digit form
 * used by Google and Microsoft Authenticator.
 */
const RFC_6238_SHA1_6 = [
  { unix: 59, token: "287082" },
  { unix: 1111111109, token: "081804" },
  { unix: 1111111111, token: "050471" },
  { unix: 1234567890, token: "005924" },
  { unix: 2000000000, token: "279037" },
  { unix: 20000000000, token: "353130" },
] as const;

function testIndependentRfc6238Vectors() {
  assert.equal(
    encodeBase32(Buffer.from(RFC_SECRET_ASCII, "ascii")),
    RFC_SECRET_BASE32,
  );
  assert.deepEqual(
    decodeBase32(RFC_SECRET_BASE32),
    Buffer.from(RFC_SECRET_ASCII, "ascii"),
  );

  for (const vector of RFC_6238_SHA1_6) {
    const now = vector.unix * 1000;
    assert.equal(
      verifyTotp(RFC_SECRET_BASE32, vector.token, now),
      true,
      `Base32 RFC vector failed at ${vector.unix}`,
    );
    assert.equal(
      verifyTotp(RFC_SECRET_HEX, vector.token, now),
      true,
      `Legacy hex RFC vector failed at ${vector.unix}`,
    );
    assert.equal(verifyTotp(RFC_SECRET_BASE32, "000000", now), false);
  }
}

function testLegacyHexCompatibility() {
  assert.equal(isLegacyHexTotpSecret(RFC_SECRET_HEX), true);
  assert.equal(isLegacyHexTotpSecret(RFC_SECRET_BASE32), false);
  const now = 59_000;
  assert.equal(verifyTotp(RFC_SECRET_HEX, "287082", now), true);
  assert.equal(
    verifyTotp(RFC_SECRET_HEX, "287082", now),
    verifyTotp(RFC_SECRET_BASE32, "287082", now),
  );
}

function testOtpauthUsesBase32() {
  const uri = technicalTotpOtpauthUri("tech@example.test", RFC_SECRET_BASE32);
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.match(uri, /secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ/);
  assert.match(uri, /algorithm=SHA1/);
  assert.match(uri, /digits=6/);
  assert.match(uri, /period=30/);
  assert.doesNotMatch(uri, /secret=313233/);

  const route = read("src/app/api/technical/mfa/route.ts");
  assert.match(route, /technicalTotpOtpauthUri/);
  assert.doesNotMatch(route, /toString\("hex"\)/);
  assert.doesNotMatch(route, /chart\.googleapis/);
  assert.doesNotMatch(route, /qrserver/);
}

function testReplayAndPayloadState() {
  const matched = matchTotpCounter(RFC_SECRET_BASE32, "287082", 59_000);
  assert.equal(matched, 1);
  assert.equal(totpCounterIsReplay(1, null), false);
  assert.equal(totpCounterIsReplay(1, 1), true);
  assert.equal(totpCounterIsReplay(2, 1), false);

  const parsedLegacy = parseMfaSecretPayload(RFC_SECRET_HEX);
  assert.equal(parsedLegacy?.secret, RFC_SECRET_HEX);
  assert.equal(parsedLegacy?.lastCounter, null);

  const serialized = serializeMfaSecretPayload({
    secret: RFC_SECRET_BASE32,
    lastCounter: 42,
  });
  const parsed = parseMfaSecretPayload(serialized);
  assert.equal(parsed?.secret, RFC_SECRET_BASE32);
  assert.equal(parsed?.lastCounter, 42);
}

function testLocalQrAndUi() {
  const uri = technicalTotpOtpauthUri("tech@example.test", RFC_SECRET_BASE32);
  const svg = technicalMfaQrSvg(uri);
  assert.match(svg, /^<svg /);
  assert.match(svg, /Authenticator QR code/);
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/);
  assert.doesNotMatch(svg, /chart\.googleapis|qrserver|quickchart/);

  const qr = read("src/lib/technical-support/qr-svg.ts");
  assert.doesNotMatch(qr, /fetch\(/);
  assert.doesNotMatch(qr, /googleapis|qrserver|quickchart/);

  const ui = read("src/components/technical-support/TechnicalAccessConsole.tsx");
  assert.match(ui, /TechnicalMfaQr/);
  assert.match(ui, /Manual setup key/);
  assert.match(ui, /Copy setup key/);
  assert.match(ui, /Google Authenticator or Microsoft Authenticator/);
  assert.match(ui, /setSecret\(null\)/);

  const admin = read("src/components/platform/TechnicalAccessAdmin.tsx");
  assert.match(admin, /Reset MFA/);
  assert.match(admin, /confirmReset: true/);
  assert.match(admin, /window\.confirm/);

  const adminLib = read("src/lib/technical-support/admin.ts");
  assert.match(adminLib, /resetTechnicalStaffMfa/);
  assert.match(adminLib, /technical_staff_mfa_reset/);
  assert.match(adminLib, /technicalSupportSession\.updateMany/);

  const route = read("src/app/api/technical/mfa/route.ts");
  assert.match(route, /technicalMfaVerifyAllowed/);
  assert.match(route, /totpCounterIsReplay/);
  assert.match(route, /mfa_verify_failed/);
}

function main() {
  testIndependentRfc6238Vectors();
  testLegacyHexCompatibility();
  testOtpauthUsesBase32();
  testReplayAndPayloadState();
  testLocalQrAndUi();
  console.log("technical-staff-mfa:selftest OK");
}

main();
