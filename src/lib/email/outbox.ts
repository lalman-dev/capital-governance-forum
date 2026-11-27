import { and, eq, sql, type SQL } from "drizzle-orm";
import { emailOutbox, registrations } from "@/db/schema";
import {
  sanitizeEmailErrorMessage,
  sendTransactionalEmail,
  type EmailDispatchResult,
  type EmailServiceDeps,
} from "@/lib/email";
import {
  buildRegistrationReceivedIdempotencyKey,
  buildSeatConfirmedIdempotencyKey,
  renderRegistrationReceivedEmail,
  renderSeatConfirmedEmail,
  type EmailTemplateKey,
  type RenderedEmailTemplate,
} from "@/lib/email/templates";
import { logger } from "@/lib/logger";

export const DEFAULT_OUTBOX_MAX_ATTEMPTS = 5;
export const OUTBOX_BACKOFF_BASE_MS = 60 * 1000;
export const OUTBOX_BACKOFF_MAX_MS = 60 * 60 * 1000;
/**
 * Minimum stale-lock recovery threshold (5 minutes).
 * Must remain substantially longer than email provider timeouts (4s–10s default,
 * 30s hard cap) so normal or timed-out dispatches never race with stale recovery.
 */
export const OUTBOX_STALE_LOCK_TIMEOUT_MS = 5 * 60 * 1000;
export const MIN_OUTBOX_STALE_LOCK_TIMEOUT_MS = 60 * 1000;
export const DEFAULT_OUTBOX_BATCH_LIMIT = 10;
export const MAX_OUTBOX_BATCH_LIMIT = 50;
export const POST_COMMIT_DISPATCH_TIMEOUT_MS = 4_000;

export interface EmailOutboxInsertChain {
  returning?: (fields: Record<string, unknown>) => Promise<Array<{ id: string }>>;
  onConflictDoNothing?: (options: Record<string, unknown>) => EmailOutboxInsertChain;
}

export interface EmailOutboxTx {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  insert: (table: any) => {
    values: (values: Record<string, unknown>) => EmailOutboxInsertChain | Promise<unknown>;
  };
}

export interface EmailOutboxDb {
  execute: (query: SQL) => Promise<unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  select: (fields?: Record<string, any>) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  update: (table: any) => any;
}

export interface ClaimedOutboxJob {
  id: string;
  registrationId: string;
  auditLogId: string | null;
  templateKey: string;
  idempotencyKey: string;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  lockedAt: Date | string | null;
  nextAttemptAt: Date | string;
}

export interface OutboxRecipientRecord {
  id: string;
  referenceCode: string;
  firstName: string;
  lastName: string;
  email: string;
  organization: string;
}

export type OutboxDispatchOutcome =
  | { status: "sent"; outboxId: string; messageId: string; attemptCount: number }
  | { status: "failed"; outboxId: string; error: string; attemptCount: number; terminal: boolean }
  | { status: "skipped"; outboxId: string; reason: string; attemptCount: number }
  | { status: "not_claimed"; outboxId: string };

export interface OutboxBatchDispatchSummary {
  claimedCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  outcomes: OutboxDispatchOutcome[];
}

export interface EmailOutboxDispatchDeps extends EmailServiceDeps {
  now?: () => Date;
  staleLockTimeoutMs?: number;
}

export function isEmailOutboxDb(candidate: unknown): candidate is EmailOutboxDb {
  if (!candidate || typeof candidate !== "object") return false;
  const record = candidate as Record<string, unknown>;
  return (
    typeof record.execute === "function" &&
    typeof record.select === "function" &&
    typeof record.update === "function"
  );
}

/**
 * Deterministic exponential backoff capped at OUTBOX_BACKOFF_MAX_MS:
 * Attempt 1 -> 1m, Attempt 2 -> 2m, Attempt 3 -> 4m, Attempt 4 -> 8m, ...
 */
export function computeOutboxRetryDelayMs(attemptCount: number): number {
  const safeExponent = Math.max(0, Math.floor(attemptCount) - 1);
  return Math.min(OUTBOX_BACKOFF_MAX_MS, OUTBOX_BACKOFF_BASE_MS * 2 ** safeExponent);
}

export function computeOutboxNextAttemptAt(now: Date, attemptCount: number): Date {
  return new Date(now.getTime() + computeOutboxRetryDelayMs(attemptCount));
}

export function getStaleLockCutoff(
  now: Date,
  staleLockTimeoutMs = OUTBOX_STALE_LOCK_TIMEOUT_MS,
): Date {
  const safeTimeoutMs = Math.max(MIN_OUTBOX_STALE_LOCK_TIMEOUT_MS, staleLockTimeoutMs);
  return new Date(now.getTime() - safeTimeoutMs);
}

async function runInsertWithOptionalConflictAndReturning(
  insertChain: unknown,
): Promise<string | null> {
  if (!insertChain || typeof insertChain !== "object") {
    await insertChain;
    return null;
  }

  let chain = insertChain as EmailOutboxInsertChain & PromiseLike<unknown>;
  if (typeof chain.onConflictDoNothing === "function") {
    chain = chain.onConflictDoNothing({
      target: emailOutbox.idempotencyKey,
    }) as EmailOutboxInsertChain & PromiseLike<unknown>;
  }

  if (typeof chain.returning === "function") {
    const rows = await chain.returning({ id: emailOutbox.id });
    return rows[0]?.id ?? null;
  }

  await chain;
  return null;
}

async function enqueueEmailOutboxRow(
  tx: EmailOutboxTx,
  params: {
    registrationId: string;
    auditLogId?: string | null;
    templateKey: EmailTemplateKey;
    idempotencyKey: string;
    maxAttempts?: number;
  },
): Promise<string | null> {
  const insertChain = tx.insert(emailOutbox).values({
    registrationId: params.registrationId,
    auditLogId: params.auditLogId ?? null,
    templateKey: params.templateKey,
    idempotencyKey: params.idempotencyKey,
    status: "pending",
    attemptCount: 0,
    maxAttempts: params.maxAttempts ?? DEFAULT_OUTBOX_MAX_ATTEMPTS,
  });

  return runInsertWithOptionalConflictAndReturning(insertChain);
}

/**
 * Enqueues a `registration_received` acknowledgment job inside the registration DB transaction.
 * Stores zero delegate PII; recipient/reference are resolved from `registrations` at dispatch time.
 */
export async function enqueueRegistrationReceivedOutbox(
  tx: EmailOutboxTx,
  params: {
    registrationId: string;
    auditLogId?: string | null;
    maxAttempts?: number;
  },
): Promise<string | null> {
  return enqueueEmailOutboxRow(tx, {
    registrationId: params.registrationId,
    auditLogId: params.auditLogId ?? null,
    templateKey: "registration_received",
    idempotencyKey: buildRegistrationReceivedIdempotencyKey(params.registrationId),
    maxAttempts: params.maxAttempts,
  });
}

/**
 * Enqueues a `seat_confirmed` approval email inside the approval DB transaction.
 * Binds `auditLogId` + `idempotencyKey` to the exact transition event.
 */
export async function enqueueSeatConfirmedOutbox(
  tx: EmailOutboxTx,
  params: {
    registrationId: string;
    auditLogId?: string | null;
    maxAttempts?: number;
  },
): Promise<string | null> {
  return enqueueEmailOutboxRow(tx, {
    registrationId: params.registrationId,
    auditLogId: params.auditLogId ?? null,
    templateKey: "seat_confirmed",
    idempotencyKey: buildSeatConfirmedIdempotencyKey(
      params.registrationId,
      params.auditLogId ?? null,
    ),
    maxAttempts: params.maxAttempts,
  });
}

function normalizeExecutedRows(result: unknown): ClaimedOutboxJob[] {
  if (Array.isArray(result)) {
    return result as ClaimedOutboxJob[];
  }
  if (result && typeof result === "object" && "rows" in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) {
      return rows as ClaimedOutboxJob[];
    }
  }
  return [];
}

/**
 * Atomically claims a specific outbox job using `FOR UPDATE SKIP LOCKED`.
 * Recovers stale `sending` locks older than `staleLockTimeoutMs` and never exceeds `max_attempts`.
 * Passes ISO-8601 strings to `sql` parameters for postgres.js compatibility.
 */
export async function claimEmailOutboxJobById(
  db: EmailOutboxDb,
  outboxId: string,
  options: { now?: Date; staleLockTimeoutMs?: number } = {},
): Promise<ClaimedOutboxJob | null> {
  const now = options.now ?? new Date();
  const staleCutoff = getStaleLockCutoff(now, options.staleLockTimeoutMs);
  const nowIso = now.toISOString();
  const staleCutoffIso = staleCutoff.toISOString();

  const result = await db.execute(sql`
    UPDATE "email_outbox" AS o
    SET
      "status" = 'sending',
      "locked_at" = ${nowIso}::timestamptz,
      "attempt_count" = o."attempt_count" + 1,
      "updated_at" = ${nowIso}::timestamptz
    FROM (
      SELECT "id"
      FROM "email_outbox"
      WHERE "id" = ${outboxId}::uuid
        AND "attempt_count" < "max_attempts"
        AND (
          ("status" = 'pending' AND "next_attempt_at" <= ${nowIso}::timestamptz)
          OR ("status" = 'failed' AND "next_attempt_at" <= ${nowIso}::timestamptz)
          OR ("status" = 'sending' AND "locked_at" <= ${staleCutoffIso}::timestamptz)
        )
      FOR UPDATE SKIP LOCKED
    ) AS candidate
    WHERE o."id" = candidate."id"
    RETURNING
      o."id",
      o."registration_id" AS "registrationId",
      o."audit_log_id" AS "auditLogId",
      o."template_key" AS "templateKey",
      o."idempotency_key" AS "idempotencyKey",
      o."status",
      o."attempt_count" AS "attemptCount",
      o."max_attempts" AS "maxAttempts",
      o."locked_at" AS "lockedAt",
      o."next_attempt_at" AS "nextAttemptAt"
  `);

  return normalizeExecutedRows(result)[0] ?? null;
}

/**
 * Atomically claims up to `limit` due or stale-locked outbox jobs using `FOR UPDATE SKIP LOCKED`.
 */
export async function claimDueEmailOutboxJobs(
  db: EmailOutboxDb,
  options: { limit?: number; now?: Date; staleLockTimeoutMs?: number } = {},
): Promise<ClaimedOutboxJob[]> {
  const rawLimit = options.limit ?? DEFAULT_OUTBOX_BATCH_LIMIT;
  const boundedLimit = Math.min(
    MAX_OUTBOX_BATCH_LIMIT,
    Math.max(1, Math.floor(rawLimit)),
  );
  const now = options.now ?? new Date();
  const staleCutoff = getStaleLockCutoff(now, options.staleLockTimeoutMs);
  const nowIso = now.toISOString();
  const staleCutoffIso = staleCutoff.toISOString();

  const result = await db.execute(sql`
    UPDATE "email_outbox" AS o
    SET
      "status" = 'sending',
      "locked_at" = ${nowIso}::timestamptz,
      "attempt_count" = o."attempt_count" + 1,
      "updated_at" = ${nowIso}::timestamptz
    FROM (
      SELECT "id"
      FROM "email_outbox"
      WHERE "attempt_count" < "max_attempts"
        AND (
          ("status" = 'pending' AND "next_attempt_at" <= ${nowIso}::timestamptz)
          OR ("status" = 'failed' AND "next_attempt_at" <= ${nowIso}::timestamptz)
          OR ("status" = 'sending' AND "locked_at" <= ${staleCutoffIso}::timestamptz)
        )
      ORDER BY "next_attempt_at" ASC, "created_at" ASC
      LIMIT ${boundedLimit}
      FOR UPDATE SKIP LOCKED
    ) AS candidate
    WHERE o."id" = candidate."id"
    RETURNING
      o."id",
      o."registration_id" AS "registrationId",
      o."audit_log_id" AS "auditLogId",
      o."template_key" AS "templateKey",
      o."idempotency_key" AS "idempotencyKey",
      o."status",
      o."attempt_count" AS "attemptCount",
      o."max_attempts" AS "maxAttempts",
      o."locked_at" AS "lockedAt",
      o."next_attempt_at" AS "nextAttemptAt"
  `);

  return normalizeExecutedRows(result);
}

function renderTemplateForOutboxJob(
  templateKey: string,
  recipient: OutboxRecipientRecord,
): RenderedEmailTemplate | null {
  switch (templateKey) {
    case "registration_received":
      return renderRegistrationReceivedEmail({
        firstName: recipient.firstName,
        lastName: recipient.lastName,
        referenceCode: recipient.referenceCode,
        organization: recipient.organization,
      });
    case "seat_confirmed":
      return renderSeatConfirmedEmail({
        firstName: recipient.firstName,
        lastName: recipient.lastName,
        referenceCode: recipient.referenceCode,
        organization: recipient.organization,
      });
    default:
      return null;
  }
}

async function updateClaimedOutboxState(
  db: EmailOutboxDb,
  job: Pick<ClaimedOutboxJob, "id" | "attemptCount">,
  values: Record<string, unknown>,
): Promise<boolean> {
  const updateChain = db
    .update(emailOutbox)
    .set(values)
    .where(
      and(
        eq(emailOutbox.id, job.id),
        eq(emailOutbox.status, "sending"),
        eq(emailOutbox.attemptCount, job.attemptCount),
      ),
    );

  if (
    updateChain &&
    typeof (updateChain as { returning?: unknown }).returning === "function"
  ) {
    const updatedRows = (await (
      updateChain as {
        returning: (cols: Record<string, unknown>) => Promise<Array<{ id: string }>>;
      }
    ).returning({ id: emailOutbox.id })) as Array<{ id: string }>;
    return updatedRows.length > 0;
  }

  await updateChain;
  return true;
}

/**
 * Resolves recipient PII dynamically from `registrations`, renders the matching template,
 * dispatches via the hardened Resend service, and persists the sanitized delivery outcome.
 */
export async function processClaimedOutboxJob(
  db: EmailOutboxDb,
  job: ClaimedOutboxJob,
  deps: EmailOutboxDispatchDeps = {},
): Promise<OutboxDispatchOutcome> {
  const finishNow = deps.now ? deps.now() : new Date();
  const isTerminal = job.attemptCount >= job.maxAttempts;

  const recipientRows = (await db
    .select({
      id: registrations.id,
      referenceCode: registrations.referenceCode,
      firstName: registrations.firstName,
      lastName: registrations.lastName,
      email: registrations.email,
      organization: registrations.organization,
    })
    .from(registrations)
    .where(eq(registrations.id, job.registrationId))
    .limit(1)) as OutboxRecipientRecord[];

  const recipient = recipientRows[0];
  if (!recipient) {
    const errorMsg = "Associated registration record was not found.";
    await updateClaimedOutboxState(db, job, {
      status: "failed",
      attemptCount: job.maxAttempts,
      lockedAt: null,
      lastError: errorMsg,
      updatedAt: finishNow,
    });
    logger.error("Email outbox dispatch aborted: registration record missing", {
      outboxId: job.id,
      registrationId: job.registrationId,
      templateKey: job.templateKey,
      attemptCount: job.attemptCount,
    });
    return {
      status: "failed",
      outboxId: job.id,
      error: errorMsg,
      attemptCount: job.attemptCount,
      terminal: true,
    };
  }

  let rendered: RenderedEmailTemplate | null = null;
  try {
    rendered = renderTemplateForOutboxJob(job.templateKey, recipient);
  } catch (error) {
    const sanitizedError = sanitizeEmailErrorMessage(error);
    await updateClaimedOutboxState(db, job, {
      status: "failed",
      attemptCount: job.maxAttempts,
      lockedAt: null,
      lastError: sanitizedError,
      updatedAt: finishNow,
    });
    logger.error("Email outbox dispatch aborted: template rendering failed", {
      outboxId: job.id,
      registrationId: job.registrationId,
      templateKey: job.templateKey,
      attemptCount: job.attemptCount,
    });
    return {
      status: "failed",
      outboxId: job.id,
      error: sanitizedError,
      attemptCount: job.attemptCount,
      terminal: true,
    };
  }

  if (!rendered) {
    const errorMsg = "Unsupported email template key.";
    await updateClaimedOutboxState(db, job, {
      status: "failed",
      attemptCount: job.maxAttempts,
      lockedAt: null,
      lastError: errorMsg,
      updatedAt: finishNow,
    });
    logger.error("Email outbox dispatch failed closed on unknown template key", {
      outboxId: job.id,
      registrationId: job.registrationId,
      templateKey: job.templateKey,
      attemptCount: job.attemptCount,
    });
    return {
      status: "failed",
      outboxId: job.id,
      error: errorMsg,
      attemptCount: job.attemptCount,
      terminal: true,
    };
  }

  const sendResult: EmailDispatchResult = await sendTransactionalEmail(
    {
      to: recipient.email,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      idempotencyKey: job.idempotencyKey,
      timeoutMs: deps.timeoutMs,
    },
    {
      getEnv: deps.getEnv,
      createClient: deps.createClient,
      timeoutMs: deps.timeoutMs,
    },
  );

  const completedNow = deps.now ? deps.now() : new Date();

  if (sendResult.status === "sent") {
    const applied = await updateClaimedOutboxState(db, job, {
      status: "sent",
      providerMessageId: sendResult.messageId.slice(0, 128),
      sentAt: completedNow,
      lockedAt: null,
      lastError: null,
      updatedAt: completedNow,
    });
    if (!applied) {
      logger.warn("Email outbox state finalization skipped: worker lease superseded", {
        outboxId: job.id,
        registrationId: job.registrationId,
        templateKey: job.templateKey,
        attemptCount: job.attemptCount,
        attemptedStatus: "sent",
      });
      return { status: "not_claimed", outboxId: job.id };
    }
    logger.info("Email outbox job delivered", {
      outboxId: job.id,
      registrationId: job.registrationId,
      templateKey: job.templateKey,
      providerMessageId: sendResult.messageId,
      attemptCount: job.attemptCount,
    });
    return {
      status: "sent",
      outboxId: job.id,
      messageId: sendResult.messageId,
      attemptCount: job.attemptCount,
    };
  }

  if (sendResult.status === "skipped_unconfigured") {
    const reason = sanitizeEmailErrorMessage(sendResult.reason);
    const applied = await updateClaimedOutboxState(db, job, {
      status: "skipped",
      lockedAt: null,
      lastError: reason,
      updatedAt: completedNow,
    });
    if (!applied) {
      logger.warn("Email outbox state finalization skipped: worker lease superseded", {
        outboxId: job.id,
        registrationId: job.registrationId,
        templateKey: job.templateKey,
        attemptCount: job.attemptCount,
        attemptedStatus: "skipped",
      });
      return { status: "not_claimed", outboxId: job.id };
    }
    logger.info("Email outbox job marked skipped because Resend is not configured", {
      outboxId: job.id,
      registrationId: job.registrationId,
      templateKey: job.templateKey,
      attemptCount: job.attemptCount,
    });
    return {
      status: "skipped",
      outboxId: job.id,
      reason,
      attemptCount: job.attemptCount,
    };
  }

  const sanitizedError = sanitizeEmailErrorMessage(sendResult.error);
  const nextAttemptAt = computeOutboxNextAttemptAt(completedNow, job.attemptCount);
  const applied = await updateClaimedOutboxState(db, job, {
    status: "failed",
    lockedAt: null,
    lastError: sanitizedError,
    nextAttemptAt,
    updatedAt: completedNow,
  });
  if (!applied) {
    logger.warn("Email outbox state finalization skipped: worker lease superseded", {
      outboxId: job.id,
      registrationId: job.registrationId,
      templateKey: job.templateKey,
      attemptCount: job.attemptCount,
      attemptedStatus: "failed",
    });
    return { status: "not_claimed", outboxId: job.id };
  }

  logger.error("Email outbox job delivery failed", {
    outboxId: job.id,
    registrationId: job.registrationId,
    templateKey: job.templateKey,
    errorCode: sendResult.errorCode,
    attemptCount: job.attemptCount,
    maxAttempts: job.maxAttempts,
    terminal: isTerminal,
  });

  return {
    status: "failed",
    outboxId: job.id,
    error: sanitizedError,
    attemptCount: job.attemptCount,
    terminal: isTerminal,
  };
}

/**
 * Bounded post-commit best-effort dispatch for one specific outbox row ID.
 * Never throws; ensures registration creation and admin approvals cannot be
 * rolled back or converted into HTTP 500 responses due to email transport issues.
 */
export async function dispatchEmailOutboxJobById(
  db: unknown,
  outboxId: string,
  deps: EmailOutboxDispatchDeps = {},
): Promise<OutboxDispatchOutcome> {
  if (!isEmailOutboxDb(db)) {
    return {
      status: "skipped",
      outboxId,
      reason: "Database client does not expose outbox query operations.",
      attemptCount: 0,
    };
  }

  try {
    const claimed = await claimEmailOutboxJobById(db, outboxId, {
      now: deps.now ? deps.now() : undefined,
      staleLockTimeoutMs: deps.staleLockTimeoutMs,
    });
    if (!claimed) {
      return { status: "not_claimed", outboxId };
    }
    return await processClaimedOutboxJob(db, claimed, deps);
  } catch (error) {
    logger.error("Unexpected failure during bounded post-commit outbox dispatch", {
      outboxId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: "failed",
      outboxId,
      error: sanitizeEmailErrorMessage(error),
      attemptCount: 0,
      terminal: false,
    };
  }
}

/**
 * Claims and processes up to `limit` due outbox jobs safely.
 */
export async function dispatchDueEmailOutboxJobs(
  db: EmailOutboxDb,
  deps: EmailOutboxDispatchDeps & { limit?: number } = {},
): Promise<OutboxBatchDispatchSummary> {
  const claimedJobs = await claimDueEmailOutboxJobs(db, {
    limit: deps.limit,
    now: deps.now ? deps.now() : undefined,
    staleLockTimeoutMs: deps.staleLockTimeoutMs,
  });

  const summary: OutboxBatchDispatchSummary = {
    claimedCount: claimedJobs.length,
    sentCount: 0,
    failedCount: 0,
    skippedCount: 0,
    outcomes: [],
  };

  for (const job of claimedJobs) {
    const outcome = await processClaimedOutboxJob(db, job, deps);
    summary.outcomes.push(outcome);
    if (outcome.status === "sent") {
      summary.sentCount += 1;
    } else if (outcome.status === "failed") {
      summary.failedCount += 1;
    } else if (outcome.status === "skipped") {
      summary.skippedCount += 1;
    }
  }

  return summary;
}
