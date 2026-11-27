import { createHmac } from "node:crypto";
import { getServerEnv } from "@/lib/env";

export class SecurityConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecurityConfigurationError";
  }
}

/**
 * Extracts a bounded client IP candidate from standard proxy headers.
 * Takes the left-most entry of `x-forwarded-for`, falling back to `x-real-ip`.
 */
export function extractClientIp(headers: Headers): string | null {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }

  return null;
}

/**
 * Produces a keyed HMAC-SHA256 pseudonym of an IP address so raw IPs are never stored.
 * Fails closed when `IP_HASH_SECRET` is missing rather than falling back to a weak default.
 */
export function pseudonymizeIp(ip: string, secretOverride?: string): string {
  const secret = secretOverride ?? getServerEnv().IP_HASH_SECRET;
  if (!secret || secret.length < 32) {
    throw new SecurityConfigurationError(
      "IP_HASH_SECRET must be configured (at least 32 characters) to pseudonymize client IPs.",
    );
  }

  const normalizedIp = ip.trim().toLowerCase();
  return createHmac("sha256", secret).update(normalizedIp).digest("hex");
}

/**
 * Strips control characters and caps length for safe User-Agent diagnostic storage.
 */
export function summarizeUserAgent(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const cleaned = userAgent.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 255);
}
