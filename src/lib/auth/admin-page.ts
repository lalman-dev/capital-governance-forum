import { redirect } from "next/navigation";
import {
  AdminAuthError,
  requireAdminSession,
  type AdminRole,
  type AuthenticatedAdminContext,
} from "@/lib/auth/admin";

export interface AdminViewerSession {
  fullName: string;
  email: string;
  role: AdminRole;
}

export function toAdminViewerSession(
  context: AuthenticatedAdminContext,
): AdminViewerSession {
  return {
    fullName: context.adminUser.fullName,
    email: context.adminUser.email,
    role: context.adminUser.role,
  };
}

export type AdminPageAuthResult =
  | { status: "authenticated"; viewer: AdminViewerSession }
  | { status: "unavailable"; message: string };

/**
 * Enforces server-side authentication & allowlist authorization on every
 * protected `/admin` Server Component page, independent of Edge middleware.
 *
 * Unauthenticated or unauthorized callers are redirected to `/admin/login`.
 * Configuration/database outages fail closed with an `unavailable` state
 * instead of redirecting back to `/admin/login` in a loop.
 */
export async function requireAdminPageSession(
  verifySession: typeof requireAdminSession = requireAdminSession,
): Promise<AdminPageAuthResult> {
  try {
    const context = await verifySession();
    return {
      status: "authenticated",
      viewer: toAdminViewerSession(context),
    };
  } catch (error) {
    if (error instanceof AdminAuthError) {
      if (error.code === "UNAUTHENTICATED" || error.code === "FORBIDDEN") {
        redirect("/admin/login");
      }
      return {
        status: "unavailable",
        message: "Administration service is temporarily unavailable. Please try again later.",
      };
    }
    throw error;
  }
}

/**
 * Checks whether the current visitor is already an active, allowlisted admin
 * so `/admin/login` can safely forward signed-in admins without causing a
 * redirect loop for unauthenticated users or non-allowlisted accounts.
 */
export async function getAuthenticatedViewerIfPresent(
  verifySession: typeof requireAdminSession = requireAdminSession,
): Promise<AdminViewerSession | null> {
  try {
    const context = await verifySession();
    return toAdminViewerSession(context);
  } catch {
    return null;
  }
}
