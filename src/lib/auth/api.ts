import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { adminUsers, type AdminUserRow } from "@/db/schema";
import { AdminAuthError, evaluateAdminAuthorization } from "@/lib/auth/admin";
import {
  createSupabaseServerClient,
  SupabaseAuthNotConfiguredError,
} from "@/lib/auth/supabase-server";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  PostgresRateLimiter,
  type RateLimiter,
  type RateLimitPolicy,
} from "@/lib/rate-limit";
import { normalizeEmail, stripControlChars } from "@/lib/registration/validation";
import { extractClientIp, pseudonymizeIp } from "@/lib/security/ip";
import { verifySameOrigin } from "@/lib/security/origin";

export const MAX_ADMIN_AUTH_BODY_BYTES = 4 * 1024;

export const ADMIN_LOGIN_IP_POLICY: RateLimitPolicy = {
  namespace: "admin-login-ip",
  limit: 10,
  windowMs: 15 * 60 * 1000,
};

export const ADMIN_LOGIN_EMAIL_POLICY: RateLimitPolicy = {
  namespace: "admin-login-email",
  limit: 5,
  windowMs: 15 * 60 * 1000,
};

const ADMIN_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
} as const;

export const adminLoginSchema = z
  .object({
    email: z
      .string({ error: "Email is required" })
      .transform(stripControlChars)
      .pipe(z.email("Please enter a valid email address").max(254, "Email is too long"))
      .transform(normalizeEmail),
    password: z
      .string({ error: "Password is required" })
      .min(8, "Password must be at least 8 characters")
      .max(256, "Password must be at most 256 characters"),
  })
  .strict();

export interface AdminAuthClientLike {
  auth: {
    signInWithPassword: (credentials: {
      email: string;
      password: string;
    }) => Promise<{ data: { user: { id: string } | null }; error: unknown }>;
    signOut: () => Promise<{ error: unknown }>;
  };
}

export interface AdminAllowlistDb {
  select: () => {
    from: (table: typeof adminUsers) => {
      where: (condition: unknown) => {
        limit: (n: number) => Promise<AdminUserRow[]>;
      };
    };
  };
}

export interface AdminAuthApiDeps {
  createSupabaseClient?: () => Promise<AdminAuthClientLike>;
  getDb?: () => AdminAllowlistDb | null;
  rateLimiter?: RateLimiter;
  getEnv?: () => ServerEnv;
  verifyOrigin?: (request: Request, siteUrl?: string) => boolean;
}

function adminJson(
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      ...ADMIN_NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

function hasJsonContentType(request: Request): boolean {
  const raw = request.headers.get("content-type");
  if (!raw) return false;
  const mediaType = raw.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

export async function handleAdminLoginPost(
  request: Request,
  deps: AdminAuthApiDeps = {},
): Promise<NextResponse> {
  const env = (deps.getEnv ?? getServerEnv)();
  const checkOrigin = deps.verifyOrigin ?? verifySameOrigin;

  if (!checkOrigin(request, env.NEXT_PUBLIC_SITE_URL)) {
    return adminJson({ success: false, error: "Request origin is not permitted." }, 403);
  }

  if (!hasJsonContentType(request)) {
    return adminJson({ success: false, error: "Content-Type must be application/json." }, 400);
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLen = Number(declaredLength);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_ADMIN_AUTH_BODY_BYTES) {
      return adminJson({ success: false, error: "Request payload is too large." }, 400);
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return adminJson({ success: false, error: "Unable to read request body." }, 400);
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_ADMIN_AUTH_BODY_BYTES) {
    return adminJson({ success: false, error: "Request payload is too large." }, 400);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return adminJson({ success: false, error: "Invalid JSON request body." }, 400);
  }

  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    return adminJson({ success: false, error: "Request body must be a JSON object." }, 400);
  }

  const parsedCredentials = adminLoginSchema.safeParse(parsedJson);
  if (!parsedCredentials.success) {
    return adminJson(
      {
        success: false,
        error: "Please enter a valid email address and password.",
      },
      400,
    );
  }

  const db = (deps.getDb ?? getDb)();
  if (!db) {
    logger.error("Admin login failed: database is not configured.");
    return adminJson(
      {
        success: false,
        error: "Authentication service is temporarily unavailable.",
      },
      503,
    );
  }

  const clientIp = extractClientIp(request.headers);
  let ipHash: string | null = null;
  if (clientIp) {
    if (env.IP_HASH_SECRET && env.IP_HASH_SECRET.length >= 32) {
      ipHash = pseudonymizeIp(clientIp, env.IP_HASH_SECRET);
    } else if (env.NODE_ENV === "production") {
      logger.error("Admin login failed: IP_HASH_SECRET is missing in production.");
      return adminJson(
        {
          success: false,
          error: "Authentication service is temporarily unavailable.",
        },
        503,
      );
    }
  }

  const rateLimiter = deps.rateLimiter ?? new PostgresRateLimiter();
  const ipRateKey =
    ipHash ??
    (clientIp
      ? createHash("sha256").update(clientIp).digest("hex")
      : "unforwarded-client");

  try {
    const ipLimit = await rateLimiter.consume(ipRateKey, ADMIN_LOGIN_IP_POLICY);
    if (!ipLimit.allowed) {
      return adminJson(
        {
          success: false,
          error: "Too many sign-in attempts. Please try again later.",
        },
        429,
        { "Retry-After": String(ipLimit.retryAfterSeconds) },
      );
    }

    const emailLimit = await rateLimiter.consume(
      parsedCredentials.data.email,
      ADMIN_LOGIN_EMAIL_POLICY,
    );
    if (!emailLimit.allowed) {
      return adminJson(
        {
          success: false,
          error: "Too many sign-in attempts. Please try again later.",
        },
        429,
        { "Retry-After": String(emailLimit.retryAfterSeconds) },
      );
    }
  } catch (error) {
    logger.error("Admin login rate limiter failed unexpectedly", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Authentication service is temporarily unavailable.",
      },
      503,
    );
  }

  let supabase: AdminAuthClientLike;
  try {
    supabase = await (deps.createSupabaseClient ?? createSupabaseServerClient)();
  } catch (error) {
    if (error instanceof SupabaseAuthNotConfiguredError) {
      logger.error("Admin login failed: Supabase Auth is not configured.");
      return adminJson(
        {
          success: false,
          error: "Authentication service is temporarily unavailable.",
        },
        503,
      );
    }
    logger.error("Admin login failed while initializing auth client", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Authentication service is temporarily unavailable.",
      },
      503,
    );
  }

  let authUserId: string | null = null;
  try {
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: parsedCredentials.data.email,
      password: parsedCredentials.data.password,
    });

    if (signInError || !data.user) {
      logger.warn("Admin login rejected: invalid credentials", {
        ipHash,
      });
      return adminJson({ success: false, error: "Invalid email or password." }, 401);
    }
    authUserId = data.user.id;
  } catch (error) {
    logger.error("Unexpected Supabase error during admin login", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Authentication service is temporarily unavailable.",
      },
      503,
    );
  }

  try {
    const rows = (await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, authUserId))
      .limit(1)) as AdminUserRow[];
    const adminRecord = rows[0];

    const context = evaluateAdminAuthorization(authUserId, adminRecord);
    logger.info("Admin login succeeded", {
      adminUserId: context.adminUser.id,
      role: context.adminUser.role,
      ipHash,
    });

    return adminJson({ success: true }, 200);
  } catch (error) {
    // Always terminate the Supabase Auth session if allowlist verification fails or DB errors
    await supabase.auth.signOut().catch(() => undefined);

    if (error instanceof AdminAuthError) {
      logger.warn("Admin login denied: authenticated user lacks active admin_users grant", {
        authUserId,
        ipHash,
      });
      return adminJson({ success: false, error: "Invalid email or password." }, 401);
    }

    logger.error("Admin login failed during allowlist verification", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Authentication service is temporarily unavailable.",
      },
      503,
    );
  }
}

export async function handleAdminLogoutPost(
  request: Request,
  deps: Pick<AdminAuthApiDeps, "createSupabaseClient" | "getEnv" | "verifyOrigin"> = {},
): Promise<NextResponse> {
  const env = (deps.getEnv ?? getServerEnv)();
  const checkOrigin = deps.verifyOrigin ?? verifySameOrigin;

  if (!checkOrigin(request, env.NEXT_PUBLIC_SITE_URL)) {
    return adminJson({ success: false, error: "Request origin is not permitted." }, 403);
  }

  let supabase: AdminAuthClientLike;
  try {
    supabase = await (deps.createSupabaseClient ?? createSupabaseServerClient)();
  } catch (error) {
    if (error instanceof SupabaseAuthNotConfiguredError) {
      return adminJson(
        {
          success: false,
          error: "Authentication service is temporarily unavailable.",
        },
        503,
      );
    }
    logger.error("Admin logout failed while initializing auth client", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Unable to complete sign out.",
      },
      500,
    );
  }

  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      logger.warn("Admin logout encountered non-fatal auth error; session treated as ended");
    }
    return adminJson({ success: true, message: "Signed out." }, 200);
  } catch (error) {
    logger.error("Unexpected error during admin logout", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Unable to complete sign out.",
      },
      500,
    );
  }
}
