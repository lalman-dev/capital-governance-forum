import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { SecurityConfigurationError } from "@/lib/security/ip";

export const DEFAULT_MIN_ELAPSED_MS = 2500;
export const DEFAULT_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
export const DEFAULT_MAX_CLOCK_SKEW_MS = 30 * 1000; // 30 seconds

const NONCE_BYTES = 16;
const NONCE_REGEX = /^[a-f0-9]{32}$/;
const SIGNATURE_REGEX = /^[a-f0-9]{64}$/;

function requireFormTokenSecret(secretOverride?: string): string {
  const secret = secretOverride ?? getServerEnv().FORM_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new SecurityConfigurationError(
      "FORM_TOKEN_SECRET must be configured (at least 32 characters) to sign form tokens.",
    );
  }
  return secret;
}

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Creates a server-signed registration timing token (`<issuedAtMs>.<nonceHex>.<hmacHex>`).
 * Contains zero user PII and uses a 128-bit CSPRNG nonce.
 */
export function createFormTimingToken(nowMs: number = Date.now(), secretOverride?: string): string {
  const secret = requireFormTokenSecret(secretOverride);
  const issuedAtMs = Math.trunc(nowMs);
  const nonce = randomBytes(NONCE_BYTES).toString("hex");
  const sig = signPayload(`${issuedAtMs}.${nonce}`, secret);
  return `${issuedAtMs}.${nonce}.${sig}`;
}

export type FormTokenVerificationResult =
  | { valid: true; elapsedMs: number }
  | {
      valid: false;
      reason:
        | "malformed"
        | "invalid_signature"
        | "future_issued"
        | "submitted_too_fast"
        | "expired";
    };

/**
 * Verifies token structure, HMAC-SHA256 signature via constant-time comparison,
 * clock-skew bounds, human dwell time, and 2-hour maximum lifetime.
 */
export function verifyFormTimingToken(
  token: string,
  options?: {
    nowMs?: number;
    minElapsedMs?: number;
    maxAgeMs?: number;
    maxClockSkewMs?: number;
    secretOverride?: string;
  },
): FormTokenVerificationResult {
  const secret = requireFormTokenSecret(options?.secretOverride);
  const parts = token.split(".");
  if (parts.length !== 3) {
    return { valid: false, reason: "malformed" };
  }

  const [rawTs, nonce, providedSig] = parts;
  if (
    !rawTs ||
    !nonce ||
    !providedSig ||
    !/^\d+$/.test(rawTs) ||
    !NONCE_REGEX.test(nonce) ||
    !SIGNATURE_REGEX.test(providedSig.toLowerCase())
  ) {
    return { valid: false, reason: "malformed" };
  }

  const issuedAtMs = Number(rawTs);
  if (!Number.isSafeInteger(issuedAtMs)) {
    return { valid: false, reason: "malformed" };
  }

  const expectedSig = signPayload(`${issuedAtMs}.${nonce}`, secret);
  const providedBuf = Buffer.from(providedSig.toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: "invalid_signature" };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const elapsedMs = nowMs - issuedAtMs;
  const maxClockSkewMs = options?.maxClockSkewMs ?? DEFAULT_MAX_CLOCK_SKEW_MS;
  const minElapsedMs = options?.minElapsedMs ?? DEFAULT_MIN_ELAPSED_MS;
  const maxAgeMs = options?.maxAgeMs ?? DEFAULT_MAX_AGE_MS;

  if (elapsedMs < -maxClockSkewMs) {
    return { valid: false, reason: "future_issued" };
  }

  if (elapsedMs < minElapsedMs) {
    return { valid: false, reason: "submitted_too_fast" };
  }

  if (elapsedMs > maxAgeMs) {
    return { valid: false, reason: "expired" };
  }

  return { valid: true, elapsedMs };
}
