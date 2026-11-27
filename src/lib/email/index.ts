import { Resend } from "resend";
import { z } from "zod";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { stripControlChars } from "@/lib/registration/validation";

export const DEFAULT_EMAIL_TIMEOUT_MS = 10_000;
const MIN_EMAIL_TIMEOUT_MS = 50;
const MAX_EMAIL_TIMEOUT_MS = 30_000;
const MAX_IDEMPOTENCY_KEY_LENGTH = 256;

export interface TransactionalEmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey?: string;
  timeoutMs?: number;
}

export type EmailErrorCode =
  | "INVALID_PAYLOAD"
  | "EMAIL_TIMEOUT"
  | "PROVIDER_ERROR"
  | "INVALID_PROVIDER_RESPONSE"
  | "UNEXPECTED_ERROR";

export type EmailDispatchResult =
  | { status: "sent"; messageId: string }
  | { status: "skipped_unconfigured"; reason: string }
  | { status: "failed"; errorCode: EmailErrorCode; error: string };

export interface ResendSendClient {
  emails: {
    send: (
      payload: {
        from: string;
        to: string;
        subject: string;
        text: string;
        html: string;
      },
      options?: { idempotencyKey?: string },
    ) => Promise<{
      data: { id?: string } | null;
      error: {
        message?: string;
        name?: string;
        statusCode?: number | null;
      } | null;
    }>;
  };
}

export interface EmailServiceDeps {
  getEnv?: () => ServerEnv;
  createClient?: (apiKey: string) => ResendSendClient;
  timeoutMs?: number;
}

const emailPayloadSchema = z.object({
  to: z
    .string()
    .transform(stripControlChars)
    .pipe(z.string().email().max(254)),
  subject: z
    .string()
    .transform(stripControlChars)
    .pipe(z.string().min(1).max(200)),
  text: z.string().min(1),
  html: z.string().min(1),
});

export function sanitizeEmailErrorMessage(raw: unknown): string {
  const rawMessage =
    typeof raw === "string"
      ? raw
      : raw instanceof Error
        ? raw.message
        : "Email dispatch failed";

  const sanitized = rawMessage
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(/\bre_[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, 200);

  return sanitized || "Email dispatch failed";
}

function resolveTimeoutMs(override?: number): number {
  if (typeof override === "number" && Number.isFinite(override)) {
    return Math.min(MAX_EMAIL_TIMEOUT_MS, Math.max(MIN_EMAIL_TIMEOUT_MS, Math.floor(override)));
  }
  return DEFAULT_EMAIL_TIMEOUT_MS;
}

function normalizeIdempotencyKey(raw?: string): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = stripControlChars(raw);
  if (!cleaned) return undefined;
  return cleaned.slice(0, MAX_IDEMPOTENCY_KEY_LENGTH);
}

class EmailTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Email dispatch timed out after ${timeoutMs}ms.`);
    this.name = "EmailTimeoutError";
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new EmailTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Hardened server-side transactional email service backed by Resend.
 * - Fails explicitly as `skipped_unconfigured` when RESEND_API_KEY or EMAIL_FROM are absent.
 * - Enforces payload validation, bounded request timeouts, and Resend `idempotencyKey`.
 * - Strips recipient PII and secret tokens from all error outputs and structured logs.
 */
export async function sendTransactionalEmail(
  payload: TransactionalEmailPayload,
  deps: EmailServiceDeps = {},
): Promise<EmailDispatchResult> {
  const env = (deps.getEnv ?? getServerEnv)();

  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    logger.info("Transactional email skipped because Resend credentials are not configured.");
    return {
      status: "skipped_unconfigured",
      reason: "RESEND_API_KEY or EMAIL_FROM is not configured",
    };
  }

  const parsedPayload = emailPayloadSchema.safeParse({
    to: payload.to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
  });

  if (!parsedPayload.success) {
    logger.warn("Transactional email rejected due to invalid payload");
    return {
      status: "failed",
      errorCode: "INVALID_PAYLOAD",
      error: "Transactional email payload failed validation.",
    };
  }

  const idempotencyKey = normalizeIdempotencyKey(payload.idempotencyKey);
  const timeoutMs = resolveTimeoutMs(payload.timeoutMs ?? deps.timeoutMs);
  const clientFactory =
    deps.createClient ?? ((apiKey: string) => new Resend(apiKey) as unknown as ResendSendClient);

  try {
    const resend = clientFactory(env.RESEND_API_KEY);
    const sendOptions = idempotencyKey ? { idempotencyKey } : undefined;
    const response = await withTimeout(
      resend.emails.send(
        {
          from: env.EMAIL_FROM,
          to: parsedPayload.data.to,
          subject: parsedPayload.data.subject,
          text: parsedPayload.data.text,
          html: parsedPayload.data.html,
        },
        sendOptions,
      ),
      timeoutMs,
    );

    if (response.error) {
      const sanitizedError = sanitizeEmailErrorMessage(response.error.message);
      logger.error("Resend email dispatch returned an error", {
        errorCode: "PROVIDER_ERROR",
        providerErrorName: response.error.name ?? "ResendError",
        ...(typeof response.error.statusCode === "number"
          ? { providerStatusCode: response.error.statusCode }
          : {}),
        hasIdempotencyKey: Boolean(idempotencyKey),
      });
      return {
        status: "failed",
        errorCode: "PROVIDER_ERROR",
        error: sanitizedError,
      };
    }

    const messageId =
      typeof response.data?.id === "string" ? response.data.id.trim() : "";
    if (!messageId) {
      logger.error("Resend email dispatch succeeded without a message identifier", {
        errorCode: "INVALID_PROVIDER_RESPONSE",
        hasIdempotencyKey: Boolean(idempotencyKey),
      });
      return {
        status: "failed",
        errorCode: "INVALID_PROVIDER_RESPONSE",
        error: "Email provider response omitted message identifier.",
      };
    }

    return {
      status: "sent",
      messageId,
    };
  } catch (error) {
    if (error instanceof EmailTimeoutError) {
      logger.error("Resend email dispatch timed out", {
        errorCode: "EMAIL_TIMEOUT",
        timeoutMs,
        hasIdempotencyKey: Boolean(idempotencyKey),
      });
      return {
        status: "failed",
        errorCode: "EMAIL_TIMEOUT",
        error: "Email dispatch timed out before provider confirmation.",
      };
    }

    const sanitizedError = sanitizeEmailErrorMessage(error);
    logger.error("Unexpected exception while sending transactional email", {
      errorCode: "UNEXPECTED_ERROR",
      errorName: error instanceof Error ? error.name : "UnknownError",
      hasIdempotencyKey: Boolean(idempotencyKey),
    });
    return {
      status: "failed",
      errorCode: "UNEXPECTED_ERROR",
      error: sanitizedError,
    };
  }
}
