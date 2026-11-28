import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import type { ResendSendClient } from "@/lib/email";
import {
  dispatchDueEmailOutboxJobs,
  isEmailOutboxDb,
  type EmailOutboxDb,
  type EmailOutboxDispatchDeps,
  type OutboxBatchDispatchSummary,
} from "@/lib/email/outbox";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export const DEFAULT_SCHEDULED_DISPATCH_BATCH_LIMIT = 5;
export const MAX_SCHEDULED_DISPATCH_BATCH_LIMIT = 10;
export const SCHEDULED_DISPATCH_EMAIL_TIMEOUT_MS = 5_000;
export const MAX_DISPATCH_BODY_BYTES = 1024;

const INTERNAL_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
} as const;

const dispatchBodySchema = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_SCHEDULED_DISPATCH_BATCH_LIMIT)
      .optional(),
  })
  .strict();

export interface ScheduledEmailDispatchDeps {
  getEnv?: () => ServerEnv;
  getDb?: () => EmailOutboxDb | null;
  dispatchDueJobs?: (
    db: EmailOutboxDb,
    deps?: EmailOutboxDispatchDeps & { limit?: number },
  ) => Promise<OutboxBatchDispatchSummary>;
  createClient?: (apiKey: string) => ResendSendClient;
  now?: () => Date;
}

function internalJson(body: Record<string, unknown>, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: INTERNAL_NO_STORE_HEADERS,
  });
}

function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}

/**
 * Constant-time secret verification using SHA-256 digests so buffer lengths
 * never diverge and never reveal CRON_SECRET length or prefix match state.
 */
function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Shared authenticated outbox dispatch handler backing both:
 * - `GET /api/internal/email/dispatch` (Vercel Cron scheduled invocations)
 * - `POST /api/internal/email/dispatch` (manual / external authenticated triggers)
 *
 * Security & reliability guarantees:
 * - Authenticates strictly via `Authorization: Bearer <CRON_SECRET>` (constant-time).
 * - Fails closed when `CRON_SECRET` is unset, <32 chars, or invalid without disclosing reason.
 * - Enforces bounded batch sizes and per-email timeouts to stay within serverless limits.
 */
async function handleScheduledEmailDispatch(
  request: Request,
  deps: ScheduledEmailDispatchDeps,
  options: { allowJsonBody: boolean },
): Promise<NextResponse> {
  let env: ServerEnv;
  try {
    env = (deps.getEnv ?? getServerEnv)();
  } catch (error) {
    logger.error("Scheduled email dispatch rejected: server env invalid", {
      method: request.method,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return internalJson({ success: false, error: "Unauthorized." }, 401);
  }

  const configuredSecret = env.CRON_SECRET ?? "";
  const providedToken = extractBearerToken(request.headers.get("authorization"));

  const isAuthorized =
    configuredSecret.length >= 32 &&
    providedToken !== null &&
    constantTimeSecretMatch(providedToken, configuredSecret);

  if (!isAuthorized) {
    logger.warn("Unauthorized scheduled email dispatch attempt", {
      method: request.method,
    });
    return internalJson({ success: false, error: "Unauthorized." }, 401);
  }

  let limit = DEFAULT_SCHEDULED_DISPATCH_BATCH_LIMIT;

  if (options.allowJsonBody) {
    const declaredLength = request.headers.get("content-length");
    if (declaredLength !== null) {
      const parsedLen = Number(declaredLength);
      if (Number.isFinite(parsedLen) && parsedLen > MAX_DISPATCH_BODY_BYTES) {
        return internalJson({ success: false, error: "Invalid request payload." }, 400);
      }
    }

    let rawBody = "";
    try {
      rawBody = await request.text();
    } catch {
      return internalJson({ success: false, error: "Unable to read request body." }, 400);
    }

    if (Buffer.byteLength(rawBody, "utf8") > MAX_DISPATCH_BODY_BYTES) {
      return internalJson({ success: false, error: "Invalid request payload." }, 400);
    }

    if (rawBody.trim().length > 0) {
      const rawContentType = request.headers.get("content-type");
      const mediaType = rawContentType?.split(";")[0]?.trim().toLowerCase();
      if (mediaType !== "application/json") {
        return internalJson(
          { success: false, error: "Content-Type must be application/json." },
          400,
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        return internalJson({ success: false, error: "Invalid JSON request body." }, 400);
      }

      if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
        return internalJson(
          { success: false, error: "Request body must be a JSON object." },
          400,
        );
      }

      const parsedBody = dispatchBodySchema.safeParse(parsedJson);
      if (!parsedBody.success) {
        return internalJson({ success: false, error: "Invalid dispatch parameters." }, 400);
      }
      if (parsedBody.data.limit !== undefined) {
        limit = parsedBody.data.limit;
      }
    }
  }

  const db = deps.getDb ? deps.getDb() : getDb();
  if (!db || !isEmailOutboxDb(db)) {
    logger.error("Scheduled email dispatch failed: database unavailable", {
      method: request.method,
    });
    return internalJson(
      { success: false, error: "Database service is temporarily unavailable." },
      503,
    );
  }

  const runDispatch = deps.dispatchDueJobs ?? dispatchDueEmailOutboxJobs;

  logger.info("Scheduled email outbox dispatch started", {
    method: request.method,
    batchLimit: limit,
  });

  try {
    const summary = await runDispatch(db, {
      limit,
      timeoutMs: SCHEDULED_DISPATCH_EMAIL_TIMEOUT_MS,
      getEnv: () => env,
      createClient: deps.createClient,
      now: deps.now,
    });

    const processedCount = summary.outcomes.length;

    if (summary.claimedCount === 0) {
      logger.info("Scheduled email outbox dispatch completed: no due jobs available", {
        method: request.method,
        claimed: 0,
        processed: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
      });
    } else {
      logger.info("Scheduled email outbox dispatch completed", {
        method: request.method,
        claimed: summary.claimedCount,
        processed: processedCount,
        sent: summary.sentCount,
        failed: summary.failedCount,
        skipped: summary.skippedCount,
      });

      if (summary.failedCount > 0) {
        logger.warn("Scheduled email outbox dispatch recorded failed deliveries", {
          method: request.method,
          failed: summary.failedCount,
          sent: summary.sentCount,
          skipped: summary.skippedCount,
        });
      }
    }

    return internalJson(
      {
        success: true,
        claimed: summary.claimedCount,
        processed: processedCount,
        sent: summary.sentCount,
        failed: summary.failedCount,
        skipped: summary.skippedCount,
      },
      200,
    );
  } catch (error) {
    logger.error("Scheduled email outbox dispatch failed unexpectedly", {
      method: request.method,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return internalJson(
      { success: false, error: "Unable to dispatch email outbox jobs." },
      500,
    );
  }
}

/**
 * GET /api/internal/email/dispatch
 * Cron-compatible handler invoked by Vercel Cron using `Authorization: Bearer <CRON_SECRET>`.
 */
export async function handleScheduledEmailDispatchGet(
  request: Request,
  deps: ScheduledEmailDispatchDeps = {},
): Promise<NextResponse> {
  return handleScheduledEmailDispatch(request, deps, { allowJsonBody: false });
}

/**
 * POST /api/internal/email/dispatch
 * Compatible internal endpoint for authenticated manual or external outbox triggers.
 */
export async function handleScheduledEmailDispatchPost(
  request: Request,
  deps: ScheduledEmailDispatchDeps = {},
): Promise<NextResponse> {
  return handleScheduledEmailDispatch(request, deps, { allowJsonBody: true });
}
