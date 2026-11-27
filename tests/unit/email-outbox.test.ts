import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emailOutbox, registrations } from "@/db/schema";
import {
  claimDueEmailOutboxJobs,
  claimEmailOutboxJobById,
  computeOutboxNextAttemptAt,
  computeOutboxRetryDelayMs,
  dispatchDueEmailOutboxJobs,
  dispatchEmailOutboxJobById,
  enqueueRegistrationReceivedOutbox,
  enqueueSeatConfirmedOutbox,
  getStaleLockCutoff,
  MAX_OUTBOX_BATCH_LIMIT,
  MIN_OUTBOX_STALE_LOCK_TIMEOUT_MS,
  OUTBOX_BACKOFF_BASE_MS,
  OUTBOX_BACKOFF_MAX_MS,
  OUTBOX_STALE_LOCK_TIMEOUT_MS,
  processClaimedOutboxJob,
  type ClaimedOutboxJob,
  type EmailOutboxDb,
  type EmailOutboxTx,
} from "@/lib/email/outbox";
import type { ServerEnv } from "@/lib/env";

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
    ...overrides,
  };
}

const REG_ID = "11111111-1111-4111-8111-111111111111";
const AUDIT_ID = "22222222-2222-4222-8222-222222222222";
const OUTBOX_ID = "33333333-3333-4333-8333-333333333333";

function extractSqlText(queryObj: unknown): string {
  const chunks = (queryObj as { queryChunks?: unknown[] })?.queryChunks;
  if (!Array.isArray(chunks)) return "";
  return chunks
    .map((chunk) => {
      if (chunk && typeof chunk === "object" && "value" in chunk) {
        const val = (chunk as { value?: unknown }).value;
        return Array.isArray(val) ? val.join("") : String(val);
      }
      return "?";
    })
    .join("");
}

function makeMockOutboxDb(config: {
  executeRows?: ClaimedOutboxJob[];
  recipientRows?: Array<{
    id: string;
    referenceCode: string;
    firstName: string;
    lastName: string;
    email: string;
    organization: string;
  }>;
} = {}) {
  const executeCalls: Array<{ sqlText: string; rawQuery: unknown }> = [];
  const updateCalls: Array<Record<string, unknown>> = [];
  const updateWhereCalls: unknown[] = [];

  const db: EmailOutboxDb = {
    execute: vi.fn(async (query) => {
      executeCalls.push({ sqlText: extractSqlText(query), rawQuery: query });
      return config.executeRows ?? [];
    }),
    select: vi.fn(() => ({
      from: (table: unknown) => {
        expect(table).toBe(registrations);
        return {
          where: () => ({
            limit: async () => config.recipientRows ?? [],
          }),
        };
      },
    })),
    update: vi.fn((table: unknown) => {
      expect(table).toBe(emailOutbox);
      return {
        set: (values: Record<string, unknown>) => {
          updateCalls.push(values);
          return {
            where: async (condition: unknown) => {
              updateWhereCalls.push(condition);
            },
          };
        },
      };
    }),
  };

  return { db, executeCalls, updateCalls, updateWhereCalls };
}

describe("transactional email outbox service (R11 Phase 4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enqueues registration_received and seat_confirmed jobs with deterministic idempotency keys and zero delegate PII", async () => {
    const inserted: Array<{ table: unknown; values: Record<string, unknown> }> = [];
    const onConflictSpy = vi.fn();

    const tx: EmailOutboxTx = {
      insert: (table) => ({
        values: (values) => {
          inserted.push({ table, values });
          return {
            onConflictDoNothing: (opts) => {
              onConflictSpy(opts);
              return {
                returning: async () => [{ id: OUTBOX_ID }],
              };
            },
          };
        },
      }),
    };

    const ackId = await enqueueRegistrationReceivedOutbox(tx, {
      registrationId: REG_ID,
      auditLogId: AUDIT_ID,
    });
    expect(ackId).toBe(OUTBOX_ID);

    const confId = await enqueueSeatConfirmedOutbox(tx, {
      registrationId: REG_ID,
      auditLogId: AUDIT_ID,
    });
    expect(confId).toBe(OUTBOX_ID);

    expect(inserted).toHaveLength(2);
    expect(inserted[0]?.table).toBe(emailOutbox);
    expect(inserted[0]?.values).toEqual({
      registrationId: REG_ID,
      auditLogId: AUDIT_ID,
      templateKey: "registration_received",
      idempotencyKey: `registration_received:${REG_ID}`,
      status: "pending",
      attemptCount: 0,
      maxAttempts: 5,
    });
    expect(inserted[1]?.values).toEqual({
      registrationId: REG_ID,
      auditLogId: AUDIT_ID,
      templateKey: "seat_confirmed",
      idempotencyKey: `seat_confirmed:${REG_ID}:${AUDIT_ID}`,
      status: "pending",
      attemptCount: 0,
      maxAttempts: 5,
    });

    for (const row of inserted) {
      expect(row.values).not.toHaveProperty("email");
      expect(row.values).not.toHaveProperty("firstName");
      expect(row.values).not.toHaveProperty("lastName");
      expect(row.values).not.toHaveProperty("organization");
    }
    expect(onConflictSpy).toHaveBeenCalledTimes(2);
  });

  it("computes deterministic exponential backoff and stale lock cutoff", () => {
    const now = new Date("2026-11-27T12:00:00.000Z");

    expect(computeOutboxRetryDelayMs(1)).toBe(OUTBOX_BACKOFF_BASE_MS); // 1m
    expect(computeOutboxRetryDelayMs(2)).toBe(OUTBOX_BACKOFF_BASE_MS * 2); // 2m
    expect(computeOutboxRetryDelayMs(3)).toBe(OUTBOX_BACKOFF_BASE_MS * 4); // 4m
    expect(computeOutboxRetryDelayMs(4)).toBe(OUTBOX_BACKOFF_BASE_MS * 8); // 8m
    expect(computeOutboxRetryDelayMs(20)).toBe(OUTBOX_BACKOFF_MAX_MS); // capped at 60m

    expect(computeOutboxNextAttemptAt(now, 2).toISOString()).toBe(
      "2026-11-27T12:02:00.000Z",
    );
    expect(getStaleLockCutoff(now).toISOString()).toBe(
      new Date(now.getTime() - OUTBOX_STALE_LOCK_TIMEOUT_MS).toISOString(),
    );
  });

  it("claims jobs atomically with FOR UPDATE SKIP LOCKED, stale lock recovery, and bounded batch limits", async () => {
    const claimedRow: ClaimedOutboxJob = {
      id: OUTBOX_ID,
      registrationId: REG_ID,
      auditLogId: AUDIT_ID,
      templateKey: "registration_received",
      idempotencyKey: `registration_received:${REG_ID}`,
      status: "sending",
      attemptCount: 1,
      maxAttempts: 5,
      lockedAt: "2026-11-27T12:00:00.000Z",
      nextAttemptAt: "2026-11-27T12:00:00.000Z",
    };

    const { db, executeCalls } = makeMockOutboxDb({ executeRows: [claimedRow] });
    const now = new Date("2026-11-27T12:00:00.000Z");

    const single = await claimEmailOutboxJobById(db, OUTBOX_ID, { now });
    expect(single).toEqual(claimedRow);
    expect(executeCalls[0]?.sqlText).toContain("FOR UPDATE SKIP LOCKED");
    expect(executeCalls[0]?.sqlText).toContain(`"attempt_count" < "max_attempts"`);
    expect(executeCalls[0]?.sqlText).toContain(`"status" = 'sending' AND "locked_at" <=`);

    const batch = await claimDueEmailOutboxJobs(db, { limit: 500, now });
    expect(batch).toEqual([claimedRow]);
    expect(executeCalls[1]?.sqlText).toContain("FOR UPDATE SKIP LOCKED");
    // Ensure raw query chunks clamped limit to MAX_OUTBOX_BATCH_LIMIT (50) and passed ISO strings
    const serializedChunks = JSON.stringify(executeCalls[1]?.rawQuery);
    expect(serializedChunks).toContain(String(MAX_OUTBOX_BATCH_LIMIT));
    expect(serializedChunks).toContain("2026-11-27T12:00:00.000Z");
    expect(serializedChunks).toContain("2026-11-27T11:55:00.000Z");
  });

  it("resolves recipient from registrations, sends matching template with idempotencyKey, and updates sent state without PII logs", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const sendSpy = vi.fn(async () => ({
      data: { id: "msg_confirmed_001" },
      error: null,
    }));

    const job: ClaimedOutboxJob = {
      id: OUTBOX_ID,
      registrationId: REG_ID,
      auditLogId: AUDIT_ID,
      templateKey: "seat_confirmed",
      idempotencyKey: `seat_confirmed:${REG_ID}:${AUDIT_ID}`,
      status: "sending",
      attemptCount: 1,
      maxAttempts: 5,
      lockedAt: "2026-11-27T12:00:00.000Z",
      nextAttemptAt: "2026-11-27T12:00:00.000Z",
    };

    const { db, updateCalls, updateWhereCalls } = makeMockOutboxDb({
      executeRows: [job],
      recipientRows: [
        {
          id: REG_ID,
          referenceCode: "CGF-26-8K4P9W2M",
          firstName: "Amina",
          lastName: "Al Mansoori",
          email: "amina@institution.ae",
          organization: "Emirates Energy Authority",
        },
      ],
    });

    const outcome = await dispatchEmailOutboxJobById(db, OUTBOX_ID, {
      getEnv: () => makeTestEnv(),
      createClient: () => ({ emails: { send: sendSpy } }),
      now: () => new Date("2026-11-27T12:00:01.000Z"),
    });

    expect(outcome).toEqual({
      status: "sent",
      outboxId: OUTBOX_ID,
      messageId: "msg_confirmed_001",
      attemptCount: 1,
    });

    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "amina@institution.ae",
        subject: "Your Seat Is Confirmed — Capital Governance Forum UAE",
      }),
      {
        idempotencyKey: `seat_confirmed:${REG_ID}:${AUDIT_ID}`,
      },
    );

    expect(updateCalls[0]).toMatchObject({
      status: "sent",
      providerMessageId: "msg_confirmed_001",
      sentAt: new Date("2026-11-27T12:00:01.000Z"),
      lockedAt: null,
      lastError: null,
    });
    const whereQuery = new PgDialect().sqlToQuery(updateWhereCalls[0] as SQL);
    expect(whereQuery.sql).toContain('"attempt_count"');
    expect(whereQuery.sql).toContain('"status"');

    const logged = JSON.stringify(infoSpy.mock.calls);
    expect(logged).not.toContain("amina@institution.ae");
    expect(logged).not.toContain("Amina");
  });

  it("handles provider failure & timeout with sanitized last_error, exponential retry scheduling, and terminal cap", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fixedNow = new Date("2026-11-27T12:00:00.000Z");

    const retryableJob: ClaimedOutboxJob = {
      id: OUTBOX_ID,
      registrationId: REG_ID,
      auditLogId: null,
      templateKey: "registration_received",
      idempotencyKey: `registration_received:${REG_ID}`,
      status: "sending",
      attemptCount: 2,
      maxAttempts: 5,
      lockedAt: fixedNow.toISOString(),
      nextAttemptAt: fixedNow.toISOString(),
    };

    const { db, updateCalls } = makeMockOutboxDb({
      recipientRows: [
        {
          id: REG_ID,
          referenceCode: "CGF-26-RETRY001",
          firstName: "Amina",
          lastName: "Al Mansoori",
          email: "sensitive@institution.ae",
          organization: "Emirates Energy",
        },
      ],
    });

    const retryOutcome = await processClaimedOutboxJob(db, retryableJob, {
      getEnv: () => makeTestEnv(),
      createClient: () => ({
        emails: {
          send: async () => ({
            data: null,
            error: {
              name: "rate_limit",
              message: "Failed sending to sensitive@institution.ae with re_live_secret123",
            },
          }),
        },
      }),
      now: () => fixedNow,
    });

    expect(retryOutcome.status).toBe("failed");
    if (retryOutcome.status === "failed") {
      expect(retryOutcome.terminal).toBe(false);
      expect(retryOutcome.attemptCount).toBe(2);
      expect(retryOutcome.error).not.toContain("sensitive@institution.ae");
      expect(retryOutcome.error).not.toContain("re_live_secret123");
    }

    expect(updateCalls[0]).toMatchObject({
      status: "failed",
      lockedAt: null,
      nextAttemptAt: new Date("2026-11-27T12:02:00.000Z"),
    });
    expect(String(updateCalls[0]?.lastError)).not.toContain("sensitive@institution.ae");
    expect(String(updateCalls[0]?.lastError)).not.toContain("re_live_secret123");

    // Final attempt hitting maxAttempts -> terminal: true
    const finalJob: ClaimedOutboxJob = { ...retryableJob, attemptCount: 5, maxAttempts: 5 };
    const timeoutOutcome = await processClaimedOutboxJob(db, finalJob, {
      getEnv: () => makeTestEnv(),
      createClient: () => ({
        emails: {
          send: () => new Promise(() => {}),
        },
      }),
      timeoutMs: 50,
      now: () => fixedNow,
    });

    expect(timeoutOutcome).toEqual({
      status: "failed",
      outboxId: OUTBOX_ID,
      error: "Email dispatch timed out before provider confirmation.",
      attemptCount: 5,
      terminal: true,
    });

    const allLogs = JSON.stringify(errorSpy.mock.calls);
    expect(allLogs).not.toContain("sensitive@institution.ae");
    expect(allLogs).not.toContain("re_live_secret123");
  });

  it("fails closed on unknown template keys and marks skipped when Resend credentials are unconfigured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});

    const sendSpy = vi.fn();
    const { db, updateCalls } = makeMockOutboxDb({
      recipientRows: [
        {
          id: REG_ID,
          referenceCode: "CGF-26-UNKNOWN1",
          firstName: "Amina",
          lastName: "Al Mansoori",
          email: "amina@institution.ae",
          organization: "Emirates Energy",
        },
      ],
    });

    const unknownTemplateOutcome = await processClaimedOutboxJob(
      db,
      {
        id: OUTBOX_ID,
        registrationId: REG_ID,
        auditLogId: null,
        templateKey: "unexpected_template",
        idempotencyKey: "unexpected:1",
        status: "sending",
        attemptCount: 1,
        maxAttempts: 5,
        lockedAt: "2026-11-27T12:00:00.000Z",
        nextAttemptAt: "2026-11-27T12:00:00.000Z",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({ emails: { send: sendSpy } }),
      },
    );

    expect(unknownTemplateOutcome).toEqual({
      status: "failed",
      outboxId: OUTBOX_ID,
      error: "Unsupported email template key.",
      attemptCount: 1,
      terminal: true,
    });
    expect(sendSpy).not.toHaveBeenCalled();
    expect(updateCalls[0]).toMatchObject({
      status: "failed",
      attemptCount: 5,
      lastError: "Unsupported email template key.",
    });

    const { db: batchDb, updateCalls: batchUpdates } = makeMockOutboxDb({
      executeRows: [
        {
          id: OUTBOX_ID,
          registrationId: REG_ID,
          auditLogId: null,
          templateKey: "registration_received",
          idempotencyKey: `registration_received:${REG_ID}`,
          status: "sending",
          attemptCount: 1,
          maxAttempts: 5,
          lockedAt: "2026-11-27T12:00:00.000Z",
          nextAttemptAt: "2026-11-27T12:00:00.000Z",
        },
      ],
      recipientRows: [
        {
          id: REG_ID,
          referenceCode: "CGF-26-SKIP0001",
          firstName: "Amina",
          lastName: "Al Mansoori",
          email: "amina@institution.ae",
          organization: "Emirates Energy",
        },
      ],
    });

    const batchSummary = await dispatchDueEmailOutboxJobs(batchDb, {
      getEnv: () => makeTestEnv({ RESEND_API_KEY: undefined, EMAIL_FROM: undefined }),
    });

    expect(batchSummary.claimedCount).toBe(1);
    expect(batchSummary.skippedCount).toBe(1);
    expect(batchSummary.sentCount).toBe(0);
    expect(batchUpdates[0]).toMatchObject({
      status: "skipped",
      lockedAt: null,
    });
  });

  it("ignores state finalization when a stale worker is fenced out, enforces stale-lock floor, and preserves idempotency keys across retries", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Stale lock cutoff cannot drop below MIN_OUTBOX_STALE_LOCK_TIMEOUT_MS (60s)
    const now = new Date("2026-11-27T12:05:00.000Z");
    expect(getStaleLockCutoff(now, 1_000).toISOString()).toBe(
      new Date(now.getTime() - MIN_OUTBOX_STALE_LOCK_TIMEOUT_MS).toISOString(),
    );

    // 1. Simulate stale worker whose DB update is fenced out (returning: [])
    const fencedDb: EmailOutboxDb = {
      execute: vi.fn(async () => []),
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: REG_ID,
                referenceCode: "CGF-26-FENCE001",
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
          where: () => ({
            returning: async () => [],
          }),
        }),
      })),
    };

    const fencedOutcome = await processClaimedOutboxJob(
      fencedDb,
      {
        id: OUTBOX_ID,
        registrationId: REG_ID,
        auditLogId: AUDIT_ID,
        templateKey: "seat_confirmed",
        idempotencyKey: `seat_confirmed:${REG_ID}:${AUDIT_ID}`,
        status: "sending",
        attemptCount: 1,
        maxAttempts: 5,
        lockedAt: "2026-11-27T12:00:00.000Z",
        nextAttemptAt: "2026-11-27T12:00:00.000Z",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({
          emails: {
            send: async () => ({ data: { id: "msg_late" }, error: null }),
          },
        }),
      },
    );

    expect(fencedOutcome).toEqual({
      status: "not_claimed",
      outboxId: OUTBOX_ID,
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).not.toHaveBeenCalled();

    // 2. Retry after timeout preserves the identical deterministic idempotencyKey
    const stableKey = `seat_confirmed:${REG_ID}:${AUDIT_ID}`;
    const sendSpy = vi
      .fn()
      .mockImplementationOnce(() => new Promise(() => {})) // attempt 1 times out
      .mockImplementationOnce(async () => ({ data: { id: "msg_retry_ok" }, error: null }));

    const { db: retryDb } = makeMockOutboxDb({
      recipientRows: [
        {
          id: REG_ID,
          referenceCode: "CGF-26-RETRYID1",
          firstName: "Amina",
          lastName: "Al Mansoori",
          email: "amina@institution.ae",
          organization: "Emirates Energy",
        },
      ],
    });

    const firstAttempt = await processClaimedOutboxJob(
      retryDb,
      {
        id: OUTBOX_ID,
        registrationId: REG_ID,
        auditLogId: AUDIT_ID,
        templateKey: "seat_confirmed",
        idempotencyKey: stableKey,
        status: "sending",
        attemptCount: 1,
        maxAttempts: 5,
        lockedAt: "2026-11-27T12:00:00.000Z",
        nextAttemptAt: "2026-11-27T12:00:00.000Z",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({ emails: { send: sendSpy } }),
        timeoutMs: 50,
      },
    );
    expect(firstAttempt.status).toBe("failed");

    const secondAttempt = await processClaimedOutboxJob(
      retryDb,
      {
        id: OUTBOX_ID,
        registrationId: REG_ID,
        auditLogId: AUDIT_ID,
        templateKey: "seat_confirmed",
        idempotencyKey: stableKey,
        status: "sending",
        attemptCount: 2,
        maxAttempts: 5,
        lockedAt: "2026-11-27T12:01:00.000Z",
        nextAttemptAt: "2026-11-27T12:01:00.000Z",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({ emails: { send: sendSpy } }),
      },
    );
    expect(secondAttempt.status).toBe("sent");
    expect(sendSpy).toHaveBeenNthCalledWith(1, expect.anything(), {
      idempotencyKey: stableKey,
    });
    expect(sendSpy).toHaveBeenNthCalledWith(2, expect.anything(), {
      idempotencyKey: stableKey,
    });

    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
