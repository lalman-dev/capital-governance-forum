import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rateLimitBuckets } from "@/db/schema";

export interface RateLimitPolicy {
  namespace: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  consume(identifier: string, policy: RateLimitPolicy, now?: Date): Promise<RateLimitResult>;
}

export class RateLimiterUnavailableError extends Error {
  constructor() {
    super("PostgreSQL rate limiter cannot operate because DATABASE_URL is not configured.");
    this.name = "RateLimiterUnavailableError";
  }
}

export function buildRateLimitKeyHash(namespace: string, identifier: string): string {
  const digest = createHash("sha256").update(`${namespace}:${identifier}`).digest("hex");
  return `${namespace}:${digest}`.slice(0, 128);
}

/**
 * Race-condition-free PostgreSQL fixed-window rate limiter using atomic
 * INSERT ... ON CONFLICT DO UPDATE row-level serialization.
 */
export class PostgresRateLimiter implements RateLimiter {
  async consume(
    identifier: string,
    policy: RateLimitPolicy,
    now: Date = new Date(),
  ): Promise<RateLimitResult> {
    const db = getDb();
    if (!db) {
      throw new RateLimiterUnavailableError();
    }

    const keyHash = buildRateLimitKeyHash(policy.namespace, identifier);
    const nextExpiresAt = new Date(now.getTime() + policy.windowMs);
    const nowIso = now.toISOString();
    const nextExpiresAtIso = nextExpiresAt.toISOString();

    const rows = await db
      .insert(rateLimitBuckets)
      .values({
        keyHash,
        windowStart: now,
        requestCount: 1,
        expiresAt: nextExpiresAt,
      })
      .onConflictDoUpdate({
        target: rateLimitBuckets.keyHash,
        set: {
          requestCount: sql`CASE WHEN ${rateLimitBuckets.expiresAt} <= ${nowIso} THEN 1 ELSE ${rateLimitBuckets.requestCount} + 1 END`,
          windowStart: sql`CASE WHEN ${rateLimitBuckets.expiresAt} <= ${nowIso} THEN ${nowIso} ELSE ${rateLimitBuckets.windowStart} END`,
          expiresAt: sql`CASE WHEN ${rateLimitBuckets.expiresAt} <= ${nowIso} THEN ${nextExpiresAtIso} ELSE ${rateLimitBuckets.expiresAt} END`,
        },
      })
      .returning({
        requestCount: rateLimitBuckets.requestCount,
        expiresAt: rateLimitBuckets.expiresAt,
      });

    const record = rows[0];
    if (!record) {
      throw new Error("Rate limit UPSERT returned no record.");
    }

    const allowed = record.requestCount <= policy.limit;
    const remaining = Math.max(0, policy.limit - record.requestCount);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((record.expiresAt.getTime() - now.getTime()) / 1000));

    return {
      allowed,
      limit: policy.limit,
      remaining,
      resetAt: record.expiresAt,
      retryAfterSeconds,
    };
  }

  async pruneExpired(now: Date = new Date()): Promise<void> {
    const db = getDb();
    if (!db) return;
    await db.delete(rateLimitBuckets).where(lt(rateLimitBuckets.expiresAt, now));
  }
}

/**
 * Deterministic in-memory rate limiter reserved strictly for isolated unit tests.
 */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly store = new Map<string, { count: number; expiresAt: number }>();

  async consume(
    identifier: string,
    policy: RateLimitPolicy,
    now: Date = new Date(),
  ): Promise<RateLimitResult> {
    const key = buildRateLimitKeyHash(policy.namespace, identifier);
    const nowMs = now.getTime();
    const existing = this.store.get(key);

    if (!existing || existing.expiresAt <= nowMs) {
      const expiresAt = nowMs + policy.windowMs;
      this.store.set(key, { count: 1, expiresAt });
      return {
        allowed: 1 <= policy.limit,
        limit: policy.limit,
        remaining: Math.max(0, policy.limit - 1),
        resetAt: new Date(expiresAt),
        retryAfterSeconds: 0,
      };
    }

    existing.count += 1;
    const allowed = existing.count <= policy.limit;
    const remaining = Math.max(0, policy.limit - existing.count);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((existing.expiresAt - nowMs) / 1000));

    return {
      allowed,
      limit: policy.limit,
      remaining,
      resetAt: new Date(existing.expiresAt),
      retryAfterSeconds,
    };
  }
}
