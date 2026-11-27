import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  dispatchEmailOutboxJobById,
  POST_COMMIT_DISPATCH_TIMEOUT_MS,
  type EmailOutboxDispatchDeps,
} from "@/lib/email/outbox";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  PostgresRateLimiter,
  type RateLimiter,
  type RateLimitPolicy,
} from "@/lib/rate-limit";
import {
  createRegistration,
  DuplicateRegistrationError,
  type RegistrationPersistenceDb,
} from "@/lib/registration/service";
import {
  normalizeRegistrationInput,
  serverRegistrationSubmissionSchema,
} from "@/lib/registration/validation";
import {
  extractClientIp,
  pseudonymizeIp,
  SecurityConfigurationError,
  summarizeUserAgent,
} from "@/lib/security/ip";
import {
  createFormTimingToken,
  verifyFormTimingToken,
} from "@/lib/security/tokens";

export const MAX_REGISTRATION_BODY_BYTES = 16 * 1024;

export const IP_RATE_LIMIT_POLICY: RateLimitPolicy = {
  namespace: "reg-ip",
  limit: 10,
  windowMs: 15 * 60 * 1000,
};

export const EMAIL_RATE_LIMIT_POLICY: RateLimitPolicy = {
  namespace: "reg-email",
  limit: 3,
  windowMs: 15 * 60 * 1000,
};

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
} as const;

const TOKEN_SECURITY_HEADERS = {
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
} as const;

export interface RegistrationApiDeps {
  getDb?: () => RegistrationPersistenceDb | null;
  rateLimiter?: RateLimiter;
  getEnv?: () => ServerEnv;
  dispatchOutboxJob?: (
    db: unknown,
    outboxId: string,
    deps?: EmailOutboxDispatchDeps,
  ) => Promise<unknown>;
}

type RegistrationFailureStage =
  | "rate_limit_ip"
  | "rate_limit_email"
  | "registration_persist";

function sanitizeDiagnosticMessage(raw: string): string {
  return raw
    .replace(/\n?params:[\s\S]*/gi, "")
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[REDACTED_URI]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .trim()
    .slice(0, 200);
}

function buildSafeErrorDiagnostics(
  error: unknown,
  stage: RegistrationFailureStage,
  isDevelopment: boolean,
): Record<string, string> {
  const errObj = error && typeof error === "object" ? (error as Record<string, unknown>) : null;
  const causeObj =
    errObj?.cause && typeof errObj.cause === "object"
      ? (errObj.cause as Record<string, unknown>)
      : null;

  const meta: Record<string, string> = {
    stage,
    errorName: error instanceof Error ? error.name : "UnknownError",
  };

  if (typeof errObj?.code === "string" && errObj.code.length > 0) {
    meta.errorCode = errObj.code;
  }
  if (causeObj instanceof Error) {
    meta.causeName = causeObj.name;
  }
  if (typeof causeObj?.code === "string" && causeObj.code.length > 0) {
    meta.causeCode = causeObj.code;
  }

  if (isDevelopment) {
    const devRaw =
      typeof causeObj?.message === "string"
        ? causeObj.message
        : error instanceof Error
          ? error.message
          : null;
    if (devRaw) {
      const sanitized = sanitizeDiagnosticMessage(devRaw);
      if (sanitized) {
        meta.sanitizedDetail = sanitized;
      }
    }
  }

  return meta;
}

function jsonNoStore(
  body: Record<string, unknown>,
  status: number,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      ...NO_STORE_HEADERS,
      ...headers,
    },
  });
}

export async function handleRegistrationTokenGet(
  deps: Pick<RegistrationApiDeps, "getEnv"> = {},
): Promise<NextResponse> {
  try {
    const env = (deps.getEnv ?? getServerEnv)();
    const token = createFormTimingToken(Date.now(), env.FORM_TOKEN_SECRET);
    return jsonNoStore({ token }, 200, TOKEN_SECURITY_HEADERS);
  } catch (error) {
    if (error instanceof SecurityConfigurationError) {
      logger.error("Registration token endpoint unavailable: missing or invalid secret configuration.");
    } else {
      logger.error("Unexpected error while issuing registration token", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }

    return jsonNoStore(
      {
        success: false,
        error: "Unable to initialize registration session. Please try again later.",
      },
      500,
      TOKEN_SECURITY_HEADERS,
    );
  }
}

function hasJsonContentType(request: Request): boolean {
  const raw = request.headers.get("content-type");
  if (!raw) return false;
  const mediaType = raw.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

function isPermittedBrowserOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  const hostHeader = request.headers.get("host")?.trim().toLowerCase();
  if (hostHeader && parsedOrigin.host.toLowerCase() === hostHeader) {
    return true;
  }

  return false;
}

export async function handleRegistrationPost(
  request: Request,
  deps: RegistrationApiDeps = {},
): Promise<NextResponse> {
  if (!hasJsonContentType(request)) {
    return jsonNoStore(
      {
        success: false,
        error: "Content-Type must be application/json.",
      },
      400,
    );
  }

  if (!isPermittedBrowserOrigin(request)) {
    return jsonNoStore(
      {
        success: false,
        error: "Request origin is not permitted.",
      },
      403,
    );
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_REGISTRATION_BODY_BYTES) {
      return jsonNoStore(
        {
          success: false,
          error: "Request payload exceeds the maximum allowed size.",
        },
        400,
      );
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonNoStore(
      {
        success: false,
        error: "Unable to read request body.",
      },
      400,
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_REGISTRATION_BODY_BYTES) {
    return jsonNoStore(
      {
        success: false,
        error: "Request payload exceeds the maximum allowed size.",
      },
      400,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return jsonNoStore(
      {
        success: false,
        error: "Invalid JSON request body.",
      },
      400,
    );
  }

  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    return jsonNoStore(
      {
        success: false,
        error: "Request body must be a JSON object.",
      },
      400,
    );
  }

  const rawRecord = parsedJson as Record<string, unknown>;
  if (typeof rawRecord.website === "string" && rawRecord.website.trim().length > 0) {
    return jsonNoStore(
      {
        success: false,
        error: "Unable to validate registration request.",
      },
      400,
    );
  }

  const env = (deps.getEnv ?? getServerEnv)();

  if (!env.FORM_TOKEN_SECRET || env.FORM_TOKEN_SECRET.length < 32) {
    logger.error("Registration submission failed: FORM_TOKEN_SECRET is missing or invalid.");
    return jsonNoStore(
      {
        success: false,
        error: "Unable to process your registration at this time. Please try again later.",
      },
      500,
    );
  }

  const parsedSubmission = serverRegistrationSubmissionSchema.safeParse(parsedJson);
  if (!parsedSubmission.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsedSubmission.error.issues) {
      const key = issue.path[0] ? String(issue.path[0]) : "request";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }

    return jsonNoStore(
      {
        success: false,
        error: "Please review the submitted registration fields.",
        fieldErrors,
      },
      400,
    );
  }

  try {
    const tokenResult = verifyFormTimingToken(parsedSubmission.data.formToken, {
      secretOverride: env.FORM_TOKEN_SECRET,
    });
    if (!tokenResult.valid) {
      return jsonNoStore(
        {
          success: false,
          error: "Form session is invalid or expired. Please refresh and try again.",
        },
        400,
      );
    }
  } catch (error) {
    if (error instanceof SecurityConfigurationError) {
      logger.error("Registration submission failed: token verification secret invalid.");
      return jsonNoStore(
        {
          success: false,
          error: "Unable to process your registration at this time. Please try again later.",
        },
        500,
      );
    }
    throw error;
  }

  const resolveDb = deps.getDb ?? getDb;
  const db = resolveDb();
  if (!db) {
    logger.error("Registration submission failed: database is not configured.");
    return jsonNoStore(
      {
        success: false,
        error: "Unable to process your registration at this time. Please try again later.",
      },
      500,
    );
  }

  const clientIp = extractClientIp(request.headers);
  let ipHash: string | null = null;
  if (clientIp) {
    if (env.IP_HASH_SECRET && env.IP_HASH_SECRET.length >= 32) {
      ipHash = pseudonymizeIp(clientIp, env.IP_HASH_SECRET);
    } else if (env.NODE_ENV === "production") {
      logger.error("Registration submission failed: IP_HASH_SECRET is missing in production.");
      return jsonNoStore(
        {
          success: false,
          error: "Unable to process your registration at this time. Please try again later.",
        },
        500,
      );
    }
  }

  const rateLimiter = deps.rateLimiter ?? new PostgresRateLimiter();
  const ipRateKey =
    ipHash ??
    (clientIp
      ? createHash("sha256").update(clientIp).digest("hex")
      : "unforwarded-client");

  let stage: RegistrationFailureStage = "rate_limit_ip";

  try {
    const ipLimit = await rateLimiter.consume(ipRateKey, IP_RATE_LIMIT_POLICY);
    if (!ipLimit.allowed) {
      return jsonNoStore(
        {
          success: false,
          error: "Too many registration attempts. Please try again later.",
        },
        429,
        { "Retry-After": String(ipLimit.retryAfterSeconds) },
      );
    }

    const normalizedInput = normalizeRegistrationInput(parsedSubmission.data);
    stage = "rate_limit_email";
    const emailLimit = await rateLimiter.consume(
      normalizedInput.emailNormalized,
      EMAIL_RATE_LIMIT_POLICY,
    );
    if (!emailLimit.allowed) {
      return jsonNoStore(
        {
          success: false,
          error: "Too many registration attempts for this email. Please try again later.",
        },
        429,
        { "Retry-After": String(emailLimit.retryAfterSeconds) },
      );
    }

    stage = "registration_persist";
    const created = await createRegistration(db, {
      input: normalizedInput,
      ipHash,
      userAgentSummary: summarizeUserAgent(request.headers.get("user-agent")),
    });

    logger.info("Registration submission persisted", {
      referenceCode: created.referenceCode,
      country: normalizedInput.country,
      industry: normalizedInput.industry,
    });

    if (created.outboxId) {
      const runDispatch = deps.dispatchOutboxJob ?? dispatchEmailOutboxJobById;
      try {
        await runDispatch(db, created.outboxId, {
          getEnv: () => env,
          timeoutMs: POST_COMMIT_DISPATCH_TIMEOUT_MS,
        });
      } catch (dispatchError) {
        logger.error("Post-commit registration acknowledgment dispatch threw unexpectedly", {
          referenceCode: created.referenceCode,
          outboxId: created.outboxId,
          errorName: dispatchError instanceof Error ? dispatchError.name : "UnknownError",
        });
      }
    }

    return jsonNoStore(
      {
        success: true,
        reference: created.referenceCode,
        message: "Your registration has been received.",
      },
      201,
    );
  } catch (error) {
    if (error instanceof DuplicateRegistrationError) {
      return jsonNoStore(
        {
          success: false,
          error: "A registration with this email address has already been submitted.",
        },
        409,
      );
    }

    logger.error(
      "Unexpected error while persisting registration",
      buildSafeErrorDiagnostics(error, stage, env.NODE_ENV === "development"),
    );

    return jsonNoStore(
      {
        success: false,
        error: "Unable to process your registration at this time. Please try again later.",
      },
      500,
    );
  }
}
