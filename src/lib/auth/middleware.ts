import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAdminAuthCookieOptions } from "@/lib/auth/cookies";
import { getServerEnv, type ServerEnv } from "@/lib/env";

const ADMIN_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
} as const;

export interface MiddlewareAuthClient {
  auth: {
    getUser: () => Promise<{ data: { user: { id: string } | null }; error: unknown }>;
  };
}

export interface AdminMiddlewareDeps {
  getEnv?: () => ServerEnv;
  createClient?: (
    request: NextRequest,
    onCookiesSet: (
      cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>,
    ) => void,
    env: ServerEnv,
  ) => MiddlewareAuthClient;
}

function applySecurityHeaders(response: NextResponse): NextResponse {
  for (const [key, value] of Object.entries(ADMIN_CACHE_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

function copyCookies(from: NextResponse, to: NextResponse): void {
  for (const cookie of from.cookies.getAll()) {
    to.cookies.set(cookie);
  }
}

export async function handleAdminMiddleware(
  request: NextRequest,
  deps: AdminMiddlewareDeps = {},
): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const isApiRoute = pathname.startsWith("/api/admin");
  const isAuthEndpoint =
    pathname === "/api/admin/auth/login" || pathname === "/api/admin/auth/logout";
  const isLoginPage = pathname === "/admin/login" || pathname === "/admin/login/";

  if (isAuthEndpoint) {
    return applySecurityHeaders(NextResponse.next({ request }));
  }

  const env = (deps.getEnv ?? getServerEnv)();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    if (isApiRoute) {
      return applySecurityHeaders(
        NextResponse.json(
          { success: false, error: "Authentication service is not configured." },
          { status: 503 },
        ),
      );
    }
    if (isLoginPage) {
      return applySecurityHeaders(NextResponse.next({ request }));
    }
    return applySecurityHeaders(
      NextResponse.redirect(new URL("/admin/login", request.url)),
    );
  }

  let response = NextResponse.next({ request });
  const enforcedCookieOptions = getAdminAuthCookieOptions(env.NODE_ENV);

  const onCookiesSet = (
    cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>,
  ) => {
    for (const { name, value } of cookiesToSet) {
      request.cookies.set(name, value);
    }
    response = NextResponse.next({ request });
    for (const { name, value, options } of cookiesToSet) {
      response.cookies.set(name, value, {
        ...options,
        ...enforcedCookieOptions,
      });
    }
  };

  const supabase = deps.createClient
    ? deps.createClient(request, onCookiesSet, env)
    : createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
        cookieOptions: enforcedCookieOptions,
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll: onCookiesSet,
        },
      });

  let isAuthenticated = false;
  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(!error && user);
  } catch {
    isAuthenticated = false;
  }

  if (!isAuthenticated) {
    if (isApiRoute) {
      const unauthJson = NextResponse.json(
        { success: false, error: "Authentication required." },
        { status: 401 },
      );
      copyCookies(response, unauthJson);
      return applySecurityHeaders(unauthJson);
    }

    if (isLoginPage) {
      return applySecurityHeaders(response);
    }

    const redirectResponse = NextResponse.redirect(new URL("/admin/login", request.url));
    copyCookies(response, redirectResponse);
    return applySecurityHeaders(redirectResponse);
  }

  return applySecurityHeaders(response);
}
