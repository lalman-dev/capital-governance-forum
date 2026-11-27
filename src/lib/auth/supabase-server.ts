import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getAdminAuthCookieOptions } from "@/lib/auth/cookies";
import { getServerEnv } from "@/lib/env";

export { getAdminAuthCookieOptions };

export class SupabaseAuthNotConfiguredError extends Error {
  constructor() {
    super(
      "Supabase Auth is not configured (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY required).",
    );
    this.name = "SupabaseAuthNotConfiguredError";
  }
}

/**
 * Creates a server-side Supabase Auth client bound to Next.js HTTP-only request cookies.
 * Note: Database domain queries go through Drizzle (`src/db`), not PostgREST.
 * Enforces `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` (in production) on all auth cookies.
 */
export async function createSupabaseServerClient() {
  const env = getServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new SupabaseAuthNotConfiguredError();
  }

  const cookieStore = await cookies();
  const enforcedCookieOptions = getAdminAuthCookieOptions(env.NODE_ENV);

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: enforcedCookieOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, {
              ...options,
              ...enforcedCookieOptions,
            });
          }
        } catch {
          // Called from a Server Component where cookie mutation is a no-op;
          // Route Handlers / middleware perform cookie refresh writes.
        }
      },
    },
  });
}
