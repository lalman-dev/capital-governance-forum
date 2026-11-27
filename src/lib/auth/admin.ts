import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { adminUsers, type AdminUserRow } from "@/db/schema";
import {
  createSupabaseServerClient,
  SupabaseAuthNotConfiguredError,
} from "@/lib/auth/supabase-server";
import { logger } from "@/lib/logger";

export type AdminRole = AdminUserRow["role"];

export type AdminAuthErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "AUTH_NOT_CONFIGURED"
  | "DB_UNAVAILABLE";

export class AdminAuthError extends Error {
  readonly code: AdminAuthErrorCode;
  readonly httpStatus: 401 | 403 | 503;

  constructor(code: AdminAuthErrorCode, message: string) {
    super(message);
    this.name = "AdminAuthError";
    this.code = code;
    this.httpStatus =
      code === "UNAUTHENTICATED"
        ? 401
        : code === "FORBIDDEN"
          ? 403
          : 503;
  }
}

export interface AuthenticatedAdminContext {
  authUserId: string;
  adminUser: AdminUserRow;
}

export interface AuthorizeAdminOptions {
  allowedRoles?: readonly AdminRole[];
}

/**
 * Pure server-side authorization evaluator against an admin_users lookup.
 * Separated from Supabase transport so authorization rules are rigorously unit-testable.
 */
export function evaluateAdminAuthorization(
  authUserId: string | null | undefined,
  adminRecord: AdminUserRow | null | undefined,
  options?: AuthorizeAdminOptions,
): AuthenticatedAdminContext {
  if (!authUserId) {
    throw new AdminAuthError("UNAUTHENTICATED", "Authentication required.");
  }

  if (!adminRecord || !adminRecord.isActive) {
    throw new AdminAuthError(
      "FORBIDDEN",
      "Authenticated user does not hold an active administrator grant.",
    );
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(adminRecord.role)) {
    throw new AdminAuthError(
      "FORBIDDEN",
      "Administrator role lacks permission for this operation.",
    );
  }

  return {
    authUserId,
    adminUser: adminRecord,
  };
}

/**
 * Verifies the caller's session via Supabase Auth `getUser()` (server-verified JWT)
 * AND enforces active allowlist membership in `admin_users`. Fails closed on any error.
 */
export async function requireAdminSession(
  options?: AuthorizeAdminOptions,
): Promise<AuthenticatedAdminContext> {
  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    if (error instanceof SupabaseAuthNotConfiguredError) {
      throw new AdminAuthError("AUTH_NOT_CONFIGURED", error.message);
    }
    throw error;
  }

  let user: { id: string } | null = null;
  let authError: unknown = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
    authError = result.error;
  } catch (error) {
    logger.error("Unexpected exception during Supabase admin session verification", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AdminAuthError("UNAUTHENTICATED", "Valid administrator session required.");
  }

  if (authError || !user) {
    logger.warn("Admin session verification failed: unauthenticated request");
    throw new AdminAuthError("UNAUTHENTICATED", "Valid administrator session required.");
  }

  const db = getDb();
  if (!db) {
    throw new AdminAuthError("DB_UNAVAILABLE", "Database connection is not configured.");
  }

  let adminRecord: AdminUserRow | undefined;
  try {
    [adminRecord] = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, user.id))
      .limit(1);
  } catch (error) {
    logger.error("Unexpected database error during admin authorization lookup", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AdminAuthError("DB_UNAVAILABLE", "Administrator authorization is temporarily unavailable.");
  }

  try {
    return evaluateAdminAuthorization(user.id, adminRecord, options);
  } catch (error) {
    if (error instanceof AdminAuthError && error.code === "FORBIDDEN") {
      logger.warn("Admin authorization denied for authenticated Supabase user", {
        authUserId: user.id,
        hasRecord: Boolean(adminRecord),
        isActive: adminRecord?.isActive ?? false,
      });
    }
    throw error;
  }
}
