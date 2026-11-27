import { afterEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCacheForTests } from "@/lib/env";
import { logger } from "@/lib/logger";
import { serializeCsvRow } from "@/lib/security/csv";
import {
  extractClientIp,
  pseudonymizeIp,
  SecurityConfigurationError,
  summarizeUserAgent,
} from "@/lib/security/ip";
import { verifySameOrigin } from "@/lib/security/origin";
import {
  createFormTimingToken,
  DEFAULT_MAX_AGE_MS,
  verifyFormTimingToken,
} from "@/lib/security/tokens";

describe("security primitives", () => {
  const secretA = "a".repeat(32);
  const secretB = "b".repeat(32);

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetServerEnvCacheForTests();
  });

  it("pseudonymizes IPs deterministically with HMAC-SHA256 and fails closed without a secret", () => {
    const h1 = pseudonymizeIp("203.0.113.42", secretA);
    const h2 = pseudonymizeIp("  203.0.113.42 ", secretA);
    const h3 = pseudonymizeIp("203.0.113.42", secretB);

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain("203.0.113.42");

    vi.stubEnv("IP_HASH_SECRET", "");
    resetServerEnvCacheForTests();
    expect(() => pseudonymizeIp("203.0.113.42")).toThrow(SecurityConfigurationError);
  });

  it("extracts bounded client IPs and sanitizes user agents", () => {
    const headers = new Headers({
      "x-forwarded-for": "198.51.100.10, 10.0.0.1",
      "user-agent": "Mozilla/5.0 TestAgent",
    });
    expect(extractClientIp(headers)).toBe("198.51.100.10");
    expect(summarizeUserAgent(headers.get("user-agent"))).toBe("Mozilla/5.0 TestAgent");
    expect(summarizeUserAgent("Mozilla/5.0\u0000\u0007 TestAgent")).toBe("Mozilla/5.0 TestAgent");
    expect(summarizeUserAgent("A".repeat(300))?.length).toBe(255);
  });

  it("signs and verifies nonce-bound form timing tokens and rejects tampering, future-issued, expired, or bot speed", () => {
    const issuedAt = 1_700_000_000_000;
    const tokenA = createFormTimingToken(issuedAt, secretA);
    const tokenB = createFormTimingToken(issuedAt, secretA);

    const parts = tokenA.split(".");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe(String(issuedAt));
    expect(parts[1]).toMatch(/^[a-f0-9]{32}$/);
    expect(parts[2]).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenA).not.toBe(tokenB); // random 128-bit nonce differs per issuance

    expect(
      verifyFormTimingToken(tokenA, {
        nowMs: issuedAt + 4000,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: true, elapsedMs: 4000 });

    expect(
      verifyFormTimingToken(tokenA, {
        nowMs: issuedAt + 500,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "submitted_too_fast" });

    expect(
      verifyFormTimingToken(tokenA, {
        nowMs: issuedAt - 60_000,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "future_issued" });

    expect(
      verifyFormTimingToken(tokenA, {
        nowMs: issuedAt + DEFAULT_MAX_AGE_MS + 1,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "expired" });

    // Tampered timestamp
    expect(
      verifyFormTimingToken(`${issuedAt - 5000}.${parts[1]}.${parts[2]}`, {
        nowMs: issuedAt + 4000,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "invalid_signature" });

    // Tampered nonce
    const flippedNonce = `${parts[1]?.[0] === "a" ? "b" : "a"}${parts[1]?.slice(1)}`;
    expect(
      verifyFormTimingToken(`${issuedAt}.${flippedNonce}.${parts[2]}`, {
        nowMs: issuedAt + 4000,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "invalid_signature" });

    // Invalid signature
    expect(
      verifyFormTimingToken(`${issuedAt}.${"a".repeat(32)}.${"0".repeat(64)}`, {
        nowMs: issuedAt + 4000,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "invalid_signature" });

    // Malformed structures
    expect(
      verifyFormTimingToken(`${issuedAt}.${"0".repeat(64)}`, {
        nowMs: issuedAt + 4000,
        secretOverride: secretA,
      }),
    ).toEqual({ valid: false, reason: "malformed" });

    // Missing secret fails closed
    vi.stubEnv("FORM_TOKEN_SECRET", "");
    resetServerEnvCacheForTests();
    expect(() => createFormTimingToken(issuedAt)).toThrow(SecurityConfigurationError);
    expect(() => verifyFormTimingToken(tokenA, { nowMs: issuedAt + 4000 })).toThrow(
      SecurityConfigurationError,
    );
  });

  it("enforces exact same-origin checks and rejects prefix-spoofing origins", () => {
    const validReq = new Request("https://forum.example.ae/api/registrations", {
      method: "POST",
      headers: {
        origin: "https://forum.example.ae",
        host: "forum.example.ae",
      },
    });
    expect(verifySameOrigin(validReq, "https://forum.example.ae")).toBe(true);

    const spoofedReq = new Request("https://forum.example.ae/api/registrations", {
      method: "POST",
      headers: {
        origin: "https://forum.example.ae.attacker.test",
        host: "forum.example.ae",
      },
    });
    expect(verifySameOrigin(spoofedReq, "https://forum.example.ae")).toBe(false);

    const missingHeadersReq = new Request("https://forum.example.ae/api/registrations", {
      method: "POST",
    });
    expect(verifySameOrigin(missingHeadersReq, "https://forum.example.ae")).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    resetServerEnvCacheForTests();
    const spoofedHostInProdReq = new Request("https://forum.example.ae/api/registrations", {
      method: "POST",
      headers: {
        origin: "https://evil.attacker.test",
        host: "evil.attacker.test",
      },
    });
    expect(verifySameOrigin(spoofedHostInProdReq, "https://forum.example.ae")).toBe(false);
  });

  it("neutralizes spreadsheet formula injection in CSV rows", () => {
    const row = serializeCsvRow([
      "=cmd|' /C calc'!A0",
      "+SUM(A1:A2)",
      "-1+1",
      "@import",
      'Normal "Quoted" Org',
      null,
    ]);

    expect(row).toBe(
      `"'=cmd|' /C calc'!A0","'+SUM(A1:A2)","'-1+1","'@import","Normal ""Quoted"" Org",""`,
    );
  });

  it("recursively redacts PII and secrets in structured logs", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    logger.info("Audit event", {
      referenceCode: "CGF-26-8K4P9W2M",
      nested: {
        email: "delegate@fund.ae",
        firstName: "Sensitive",
        lastName: "Name",
        fullName: "Sensitive Name",
        ip: "203.0.113.1",
      },
    });

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(infoSpy.mock.calls[0]?.[0])) as {
      meta: { referenceCode: string; nested: Record<string, string> };
    };
    expect(logged.meta.referenceCode).toBe("CGF-26-8K4P9W2M");
    expect(logged.meta.nested.email).toBe("[REDACTED]");
    expect(logged.meta.nested.firstName).toBe("[REDACTED]");
    expect(logged.meta.nested.lastName).toBe("[REDACTED]");
    expect(logged.meta.nested.fullName).toBe("[REDACTED]");
    expect(logged.meta.nested.ip).toBe("[REDACTED]");
  });
});
