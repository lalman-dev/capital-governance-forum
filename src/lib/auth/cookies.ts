import type { ServerEnv } from "@/lib/env";

export interface AdminAuthCookieOptions {
  path: "/";
  sameSite: "lax";
  httpOnly: true;
  secure: boolean;
}

/**
 * Enforces strict server-only session cookie attributes for Supabase SSR auth.
 */
export function getAdminAuthCookieOptions(nodeEnv: ServerEnv["NODE_ENV"]): AdminAuthCookieOptions {
  return {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: nodeEnv === "production",
  };
}
