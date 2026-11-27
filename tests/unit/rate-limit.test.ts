import { drizzle } from "drizzle-orm/postgres-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as dbModule from "@/db";
import * as schema from "@/db/schema";
import { resetServerEnvCacheForTests } from "@/lib/env";
import {
  buildRateLimitKeyHash,
  InMemoryRateLimiter,
  PostgresRateLimiter,
  RateLimiterUnavailableError,
} from "@/lib/rate-limit";

describe("rate-limiting abstraction", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetServerEnvCacheForTests();
  });

  it("hashes rate-limit identifiers so raw IPs/emails are never stored in keys", () => {
    const keyHash = buildRateLimitKeyHash("reg-ip", "203.0.113.5");
    expect(keyHash.startsWith("reg-ip:")).toBe(true);
    expect(keyHash).not.toContain("203.0.113.5");
    expect(keyHash.length).toBeLessThanOrEqual(128);
  });

  it("enforces request limits per window and resets after window expiration", async () => {
    const limiter = new InMemoryRateLimiter();
    const policy = { namespace: "registration", limit: 2, windowMs: 60_000 };
    const t0 = new Date("2026-11-26T12:00:00Z");

    const r1 = await limiter.consume("ip-hash-1", policy, t0);
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);

    const r2 = await limiter.consume("ip-hash-1", policy, new Date(t0.getTime() + 10_000));
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);

    const r3 = await limiter.consume("ip-hash-1", policy, new Date(t0.getTime() + 20_000));
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.retryAfterSeconds).toBe(40);

    // Different identifier remains unaffected
    const other = await limiter.consume("ip-hash-2", policy, new Date(t0.getTime() + 20_000));
    expect(other.allowed).toBe(true);

    // Window expires cleanly
    const afterWindow = await limiter.consume("ip-hash-1", policy, new Date(t0.getTime() + 61_000));
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(1);
  });

  it("fails explicitly on PostgresRateLimiter when DATABASE_URL is absent", async () => {
    vi.stubEnv("DATABASE_URL", "");
    resetServerEnvCacheForTests();

    const pgLimiter = new PostgresRateLimiter();
    await expect(
      pgLimiter.consume("ip-hash-1", { namespace: "registration", limit: 5, windowMs: 60_000 }),
    ).rejects.toThrow(RateLimiterUnavailableError);
  });

  it("serializes all SQL timestamp parameters as ISO-8601 strings instead of raw Date objects through Drizzle postgres-js", async () => {
    const capturedCalls: Array<{ query: string; params: unknown[] }> = [];
    const now = new Date("2026-11-27T13:36:57.000Z");
    const expectedExpiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    // Mimics postgres.js client wrapped by drizzle-orm/postgres-js (`transparentParser` on OID 1184):
    // any raw Date reaching wire serialization throws ERR_INVALID_ARG_TYPE just like Buffer.write().
    const fakePgClient = {
      options: {
        parsers: {} as Record<string, (v: unknown) => unknown>,
        serializers: {} as Record<string, (v: unknown) => unknown>,
      },
      unsafe(query: string, params: unknown[] = []) {
        for (const param of params) {
          const serialized =
            param instanceof Date
              ? (fakePgClient.options.serializers["1184"]?.(param) ?? param.toISOString())
              : param;
          if (serialized instanceof Date) {
            throw Object.assign(
              new TypeError('The "string" argument must be of type string or Buffer'),
              { code: "ERR_INVALID_ARG_TYPE" },
            );
          }
        }
        capturedCalls.push({ query, params });
        return {
          values: async () => [[1, expectedExpiresAt.toISOString()]],
        };
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fakeDb = drizzle(fakePgClient as any, { schema });
    vi.spyOn(dbModule, "getDb").mockReturnValue(fakeDb);

    const pgLimiter = new PostgresRateLimiter();
    const result = await pgLimiter.consume(
      "client-identifier",
      { namespace: "reg-ip", limit: 10, windowMs: 15 * 60 * 1000 },
      now,
    );

    expect(capturedCalls).toHaveLength(1);
    const call = capturedCalls[0]!;
    expect(call.query.toLowerCase()).toContain('insert into "rate_limit_buckets"');
    expect(call.query.toLowerCase()).toContain('on conflict ("key_hash") do update');

    // Every parameter bound to postgres.js must be primitive (string/number), never a raw Date object.
    for (const param of call.params) {
      expect(param instanceof Date).toBe(false);
    }
    expect(call.params).toEqual([
      buildRateLimitKeyHash("reg-ip", "client-identifier"),
      now.toISOString(),
      1,
      expectedExpiresAt.toISOString(),
      now.toISOString(),
      now.toISOString(),
      now.toISOString(),
      now.toISOString(),
      expectedExpiresAt.toISOString(),
    ]);

    expect(result).toEqual({
      allowed: true,
      limit: 10,
      remaining: 9,
      resetAt: expectedExpiresAt,
      retryAfterSeconds: 0,
    });
  });
});
