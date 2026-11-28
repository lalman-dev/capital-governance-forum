import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as dispatchRoute from "@/app/api/internal/email/dispatch/route";
import {
  DEFAULT_SCHEDULED_DISPATCH_BATCH_LIMIT,
  handleScheduledEmailDispatchGet,
  handleScheduledEmailDispatchPost,
  MAX_SCHEDULED_DISPATCH_BATCH_LIMIT,
  SCHEDULED_DISPATCH_EMAIL_TIMEOUT_MS,
} from "@/lib/email/dispatch-api";
import type { EmailOutboxDb } from "@/lib/email/outbox";
import { resetServerEnvCacheForTests, type ServerEnv } from "@/lib/env";

const TEST_CRON_SECRET = "c".repeat(32);

function makeTestEnv(overrides: Partial<ServerEnv> = {}): ServerEnv {
  return {
    NODE_ENV: "test",
    NEXT_PUBLIC_SITE_URL: "https://forum.example.ae",
    DATABASE_URL: "postgres://user:pass@localhost:5432/test",
    DIRECT_DATABASE_URL: "postgres://user:pass@localhost:5432/test",
    NEXT_PUBLIC_SUPABASE_URL: undefined,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    IP_HASH_SECRET: "a".repeat(32),
    FORM_TOKEN_SECRET: "b".repeat(32),
    RESEND_API_KEY: "re_test_key_1234567890",
    EMAIL_FROM: "forum@example.ae",
    CRON_SECRET: TEST_CRON_SECRET,
    ...overrides,
  };
}

function makeFakeOutboxDb(): EmailOutboxDb {
  return {
    execute: vi.fn(async () => []),
    select: vi.fn(),
    update: vi.fn(),
  };
}

function makeDispatchRequest(options: {
  method?: "GET" | "POST";
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
  rawText?: string;
} = {}) {
  const method = options.method ?? "POST";
  const hasBody = method !== "GET" && (options.rawText !== undefined || options.body !== undefined);
  return new Request(
    options.url ?? "https://forum.example.ae/api/internal/email/dispatch",
    {
      method,
      headers: {
        ...(hasBody ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
      ...(hasBody
        ? { body: options.rawText ?? JSON.stringify(options.body) }
        : {}),
    },
  );
}

describe("GET & POST /api/internal/email/dispatch (R11 + Automated Vercel Cron)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetServerEnvCacheForTests();
    vi.restoreAllMocks();
  });

  it("configures Vercel Cron every 5 minutes pointing to the dispatch route", () => {
    const raw = readFileSync(path.join(process.cwd(), "vercel.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      crons?: Array<{ path: string; schedule: string }>;
    };

    expect(parsed.crons).toEqual([
      {
        path: "/api/internal/email/dispatch",
        schedule: "*/5 * * * *",
      },
    ]);
  });

  it("exposes GET and POST handlers only and never defines PUT, PATCH, or DELETE", () => {
    expect(dispatchRoute.dynamic).toBe("force-dynamic");
    expect(typeof dispatchRoute.GET).toBe("function");
    expect(typeof dispatchRoute.POST).toBe("function");
    expect((dispatchRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((dispatchRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((dispatchRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });

  it("fails closed on GET and POST for missing CRON_SECRET, short secret, missing header, wrong token, or query-param secret without leaking secret state", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dispatchDueJobs = vi.fn();

    for (const method of ["GET", "POST"] as const) {
      const invoke = method === "GET" ? handleScheduledEmailDispatchGet : handleScheduledEmailDispatchPost;

      // 1. Server CRON_SECRET missing -> identical 401
      const resUnset = await invoke(
        makeDispatchRequest({
          method,
          headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        }),
        {
          getEnv: () => makeTestEnv({ CRON_SECRET: undefined }),
          getDb: () => makeFakeOutboxDb(),
          dispatchDueJobs,
        },
      );
      expect(resUnset.status).toBe(401);
      const bodyUnset = (await resUnset.json()) as { success: boolean; error: string };
      expect(bodyUnset).toEqual({ success: false, error: "Unauthorized." });

      // 2. Server CRON_SECRET too short -> identical 401
      const resShort = await invoke(
        makeDispatchRequest({
          method,
          headers: { authorization: `Bearer short-secret` },
        }),
        {
          getEnv: () => makeTestEnv({ CRON_SECRET: "short-secret" }),
          getDb: () => makeFakeOutboxDb(),
          dispatchDueJobs,
        },
      );
      expect(resShort.status).toBe(401);
      expect(await resShort.json()).toEqual(bodyUnset);

      // 3. Missing Authorization header -> identical 401
      const resMissing = await invoke(makeDispatchRequest({ method }), {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeOutboxDb(),
        dispatchDueJobs,
      });
      expect(resMissing.status).toBe(401);
      expect(await resMissing.json()).toEqual(bodyUnset);

      // 4. Query parameter secret rejected -> identical 401
      const resQuery = await invoke(
        makeDispatchRequest({
          method,
          url: `https://forum.example.ae/api/internal/email/dispatch?secret=${TEST_CRON_SECRET}`,
        }),
        {
          getEnv: () => makeTestEnv(),
          getDb: () => makeFakeOutboxDb(),
          dispatchDueJobs,
        },
      );
      expect(resQuery.status).toBe(401);

      // 5. Incorrect bearer token -> identical 401
      const resWrong = await invoke(
        makeDispatchRequest({
          method,
          headers: { authorization: `Bearer ${"x".repeat(32)}` },
        }),
        {
          getEnv: () => makeTestEnv(),
          getDb: () => makeFakeOutboxDb(),
          dispatchDueJobs,
        },
      );
      expect(resWrong.status).toBe(401);
    }

    expect(dispatchDueJobs).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    const allLogs = JSON.stringify(warnSpy.mock.calls);
    expect(allLogs).toContain("Unauthorized scheduled email dispatch attempt");
    expect(allLogs).not.toContain(TEST_CRON_SECRET);
    expect(allLogs).not.toContain("x".repeat(32));
  });

  it("rejects unauthorized requests and handles missing DB securely via exported route GET handler", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    // Missing CRON_SECRET in runtime env -> fails closed with 401
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("CRON_SECRET", "");
    resetServerEnvCacheForTests();

    const missingSecretRes = await dispatchRoute.GET(
      makeDispatchRequest({
        method: "GET",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
    );
    expect(missingSecretRes.status).toBe(401);

    // Valid CRON_SECRET, unauthenticated request -> 401
    vi.stubEnv("CRON_SECRET", TEST_CRON_SECRET);
    resetServerEnvCacheForTests();

    const unauthRes = await dispatchRoute.GET(makeDispatchRequest({ method: "GET" }));
    expect(unauthRes.status).toBe(401);

    // Valid CRON_SECRET, no DATABASE_URL configured -> 503
    vi.stubEnv("DATABASE_URL", "");
    resetServerEnvCacheForTests();
    const noDbRes = await dispatchRoute.GET(
      makeDispatchRequest({
        method: "GET",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
    );
    expect(noDbRes.status).toBe(503);
  });

  it("handles authorized GET cron invocations cleanly with default batch bounds and structured logs", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fakeDb = makeFakeOutboxDb();

    // Empty queue succeeds and logs explicitly
    const emptyDispatch = vi.fn(async () => ({
      claimedCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      outcomes: [],
    }));

    const emptyRes = await handleScheduledEmailDispatchGet(
      makeDispatchRequest({
        method: "GET",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => fakeDb,
        dispatchDueJobs: emptyDispatch,
      },
    );

    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers.get("cache-control")).toContain("no-store");
    expect(emptyRes.headers.get("x-robots-tag")).toContain("noindex");
    expect(await emptyRes.json()).toEqual({
      success: true,
      claimed: 0,
      processed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    });
    expect(emptyDispatch).toHaveBeenCalledWith(
      fakeDb,
      expect.objectContaining({
        limit: DEFAULT_SCHEDULED_DISPATCH_BATCH_LIMIT,
        timeoutMs: SCHEDULED_DISPATCH_EMAIL_TIMEOUT_MS,
      }),
    );

    const emptyLogs = JSON.stringify(infoSpy.mock.calls);
    expect(emptyLogs).toContain("Scheduled email outbox dispatch started");
    expect(emptyLogs).toContain("Scheduled email outbox dispatch completed: no due jobs available");
    expect(emptyLogs).not.toContain(TEST_CRON_SECRET);

    infoSpy.mockClear();

    // Non-empty queue with mixed sent/failed outcomes logs summary and failure warning without PII
    const mixedDispatch = vi.fn(async () => ({
      claimedCount: 2,
      sentCount: 1,
      failedCount: 1,
      skippedCount: 0,
      outcomes: [
        {
          status: "sent" as const,
          outboxId: "outbox-get-1",
          messageId: "msg-get-1",
          attemptCount: 1,
        },
        {
          status: "failed" as const,
          outboxId: "outbox-get-2",
          error: "Resend temporary error",
          attemptCount: 2,
          terminal: false,
        },
      ],
    }));

    const processedRes = await handleScheduledEmailDispatchGet(
      makeDispatchRequest({
        method: "GET",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => fakeDb,
        dispatchDueJobs: mixedDispatch,
      },
    );

    expect(processedRes.status).toBe(200);
    expect(await processedRes.json()).toEqual({
      success: true,
      claimed: 2,
      processed: 2,
      sent: 1,
      failed: 1,
      skipped: 0,
    });
    expect(JSON.stringify(infoSpy.mock.calls)).toContain("Scheduled email outbox dispatch completed");
    expect(JSON.stringify(warnSpy.mock.calls)).toContain(
      "Scheduled email outbox dispatch recorded failed deliveries",
    );
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain(TEST_CRON_SECRET);
  });

  it("preserves POST behavior, processes due outbox jobs, returns sanitized counts without PII, and enforces batch bounds", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fakeDb = makeFakeOutboxDb();

    const dispatchDueJobs = vi.fn(async () => ({
      claimedCount: 3,
      sentCount: 2,
      failedCount: 1,
      skippedCount: 0,
      outcomes: [
        {
          status: "sent" as const,
          outboxId: "outbox-1",
          messageId: "msg-1",
          attemptCount: 1,
        },
        {
          status: "sent" as const,
          outboxId: "outbox-2",
          messageId: "msg-2",
          attemptCount: 1,
        },
        {
          status: "failed" as const,
          outboxId: "outbox-3",
          error: "Provider error",
          attemptCount: 2,
          terminal: false,
        },
      ],
    }));

    // Empty body uses default bounded limit (5) and timeout (5000ms)
    const okRes = await handleScheduledEmailDispatchPost(
      makeDispatchRequest({
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => fakeDb,
        dispatchDueJobs,
      },
    );

    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toContain("no-store");
    expect(okRes.headers.get("x-robots-tag")).toContain("noindex");
    expect(await okRes.json()).toEqual({
      success: true,
      claimed: 3,
      processed: 3,
      sent: 2,
      failed: 1,
      skipped: 0,
    });
    expect(dispatchDueJobs).toHaveBeenCalledWith(
      fakeDb,
      expect.objectContaining({
        limit: DEFAULT_SCHEDULED_DISPATCH_BATCH_LIMIT,
        timeoutMs: SCHEDULED_DISPATCH_EMAIL_TIMEOUT_MS,
      }),
    );

    // Explicit valid limit within bounds
    const boundedRes = await handleScheduledEmailDispatchPost(
      makeDispatchRequest({
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        body: { limit: MAX_SCHEDULED_DISPATCH_BATCH_LIMIT },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => fakeDb,
        dispatchDueJobs,
      },
    );
    expect(boundedRes.status).toBe(200);

    // Exceeding batch cap or unknown keys -> 400
    const overLimitRes = await handleScheduledEmailDispatchPost(
      makeDispatchRequest({
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        body: { limit: MAX_SCHEDULED_DISPATCH_BATCH_LIMIT + 1 },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => fakeDb,
        dispatchDueJobs,
      },
    );
    expect(overLimitRes.status).toBe(400);

    const extraKeyRes = await handleScheduledEmailDispatchPost(
      makeDispatchRequest({
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        body: { limit: 2, force: true },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => fakeDb,
        dispatchDueJobs,
      },
    );
    expect(extraKeyRes.status).toBe(400);

    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain(TEST_CRON_SECRET);
  });

  it("handles concurrent GET and POST invocations safely without double-claiming, preserves idempotency keys, and sanitizes DB/unexpected errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    // Simulate two concurrent invocations (one GET cron, one POST trigger) sharing an atomic lock set
    const claimedIds = new Set<string>();
    const db = {
      execute: vi.fn(async () => {
        if (claimedIds.has("outbox-concurrent-1")) {
          return [];
        }
        claimedIds.add("outbox-concurrent-1");
        return [
          {
            id: "outbox-concurrent-1",
            registrationId: "reg-1",
            auditLogId: null,
            templateKey: "registration_received",
            idempotencyKey: "registration_received:reg-1",
            status: "sending",
            attemptCount: 1,
            maxAttempts: 5,
            lockedAt: "2026-11-27T12:00:00.000Z",
            nextAttemptAt: "2026-11-27T12:00:00.000Z",
          },
        ];
      }),
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: "reg-1",
                referenceCode: "CGF-26-CONCUR1",
                firstName: "Amina",
                lastName: "Al Mansoori",
                email: "amina@institution.ae",
                organization: "Emirates Energy",
              },
            ],
          }),
        }),
      })),
      update: vi.fn(() => ({
        set: () => ({
          where: async () => undefined,
        }),
      })),
    } satisfies EmailOutboxDb;

    const sendSpy = vi.fn(async () => ({
      data: { id: "msg_concur_1" },
      error: null,
    }));

    const [resA, resB] = await Promise.all([
      handleScheduledEmailDispatchGet(
        makeDispatchRequest({
          method: "GET",
          headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        }),
        {
          getEnv: () => makeTestEnv(),
          getDb: () => db,
          createClient: () => ({ emails: { send: sendSpy } }),
        },
      ),
      handleScheduledEmailDispatchPost(
        makeDispatchRequest({
          method: "POST",
          headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        }),
        {
          getEnv: () => makeTestEnv(),
          getDb: () => db,
          createClient: () => ({ emails: { send: sendSpy } }),
        },
      ),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(await resA.json()).toEqual({
      success: true,
      claimed: 1,
      processed: 1,
      sent: 1,
      failed: 0,
      skipped: 0,
    });
    expect(await resB.json()).toEqual({
      success: true,
      claimed: 0,
      processed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    });
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "forum@example.ae",
        to: "amina@institution.ae",
      }),
      { idempotencyKey: "registration_received:reg-1" },
    );

    // Ensure PII never appears in console info logs
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain("amina@institution.ae");

    // Dispatcher exception -> sanitized 500
    const errRes = await handleScheduledEmailDispatchGet(
      makeDispatchRequest({
        method: "GET",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeOutboxDb(),
        dispatchDueJobs: async () => {
          throw new Error("raw postgres error: secret schema detail");
        },
      },
    );
    expect(errRes.status).toBe(500);
    const errJson = (await errRes.json()) as { success: boolean; error: string };
    expect(errJson).toEqual({
      success: false,
      error: "Unable to dispatch email outbox jobs.",
    });

    // Missing DB -> 503
    const unavailableRes = await handleScheduledEmailDispatchPost(
      makeDispatchRequest({
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => null,
      },
    );
    expect(unavailableRes.status).toBe(503);
  });
});
