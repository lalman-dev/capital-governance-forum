import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminUserRow } from "@/db/schema";
import {
  handleAdminLoginPost,
  handleAdminLogoutPost,
  MAX_ADMIN_AUTH_BODY_BYTES,
  type AdminAllowlistDb,
  type AdminAuthClientLike,
} from "@/lib/auth/api";
import { handleAdminMiddleware } from "@/lib/auth/middleware";
import type { ServerEnv } from "@/lib/env";
import { InMemoryRateLimiter } from "@/lib/rate-limit";
import { config as middlewareConfig } from "@/middleware";

const TEST_SITE_URL = "https://forum.example.ae";

function makeTestEnv(overrides: Partial<ServerEnv> = {}): ServerEnv {
  return {
    NODE_ENV: "test",
    NEXT_PUBLIC_SITE_URL: TEST_SITE_URL,
    DATABASE_URL: "postgres://user:pass@localhost:5432/test",
    DIRECT_DATABASE_URL: "postgres://user:pass@localhost:5432/test",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-test-key",
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    IP_HASH_SECRET: "a".repeat(32),
    FORM_TOKEN_SECRET: "b".repeat(32),
    RESEND_API_KEY: undefined,
    EMAIL_FROM: undefined,
    ...overrides,
  };
}

function makeLoginRequest(
  body: unknown,
  options: { headers?: Record<string, string>; rawText?: string } = {},
) {
  const payload = options.rawText ?? JSON.stringify(body);
  return new Request(`${TEST_SITE_URL}/api/admin/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: TEST_SITE_URL,
      host: "forum.example.ae",
      "x-forwarded-for": "198.51.100.10",
      ...options.headers,
    },
    body: payload,
  });
}

function makeLogoutRequest(headers: Record<string, string> = {}) {
  return new Request(`${TEST_SITE_URL}/api/admin/auth/logout`, {
    method: "POST",
    headers: {
      origin: TEST_SITE_URL,
      host: "forum.example.ae",
      ...headers,
    },
  });
}

const activeAdmin: AdminUserRow = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@forum.example.ae",
  fullName: "Forum Director",
  role: "super_admin",
  isActive: true,
  createdAt: new Date("2026-11-26T00:00:00Z"),
  updatedAt: new Date("2026-11-26T00:00:00Z"),
};

function makeFakeAllowlistDb(rows: AdminUserRow[]): AdminAllowlistDb {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => rows,
        }),
      }),
    }),
  };
}

function makeFakeAuthClient(overrides: Partial<AdminAuthClientLike["auth"]> = {}): AdminAuthClientLike {
  return {
    auth: {
      signInWithPassword: vi.fn(async () => ({
        data: { user: { id: activeAdmin.id } },
        error: null,
      })),
      signOut: vi.fn(async () => ({ error: null })),
      ...overrides,
    },
  };
}

describe("POST /api/admin/auth/login", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects missing fields, invalid email, invalid password length, unexpected fields, malformed JSON, wrong Content-Type, and oversized payload", async () => {
    const authClient = makeFakeAuthClient();
    const deps = {
      getEnv: () => makeTestEnv(),
      getDb: () => makeFakeAllowlistDb([activeAdmin]),
      rateLimiter: new InMemoryRateLimiter(),
      createSupabaseClient: async () => authClient,
    };

    const cases: Request[] = [
      makeLoginRequest({ email: "admin@forum.example.ae" }), // missing password
      makeLoginRequest({ password: "ValidPassword123!" }), // missing email
      makeLoginRequest({ email: "not-an-email", password: "ValidPassword123!" }), // invalid email
      makeLoginRequest({ email: "admin@forum.example.ae", password: "short" }), // < 8 chars
      makeLoginRequest({ email: "admin@forum.example.ae", password: "x".repeat(300) }), // > 256 chars
      makeLoginRequest({
        email: "admin@forum.example.ae",
        password: "ValidPassword123!",
        role: "super_admin",
      }), // unexpected field
      makeLoginRequest(null, { rawText: "{bad-json" }), // malformed JSON
      new Request(`${TEST_SITE_URL}/api/admin/auth/login`, {
        method: "POST",
        headers: { "content-type": "text/plain", origin: TEST_SITE_URL },
        body: "{}",
      }), // non-JSON Content-Type
      makeLoginRequest({
        email: "admin@forum.example.ae",
        password: "P".repeat(MAX_ADMIN_AUTH_BODY_BYTES + 200),
      }), // oversized payload
    ];

    for (const req of cases) {
      const res = await handleAdminLoginPost(req, deps);
      expect(res.status).toBe(400);
    }

    expect(authClient.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests with 403", async () => {
    const res = await handleAdminLoginPost(
      makeLoginRequest(
        { email: "admin@forum.example.ae", password: "ValidPassword123!" },
        { headers: { origin: "https://attacker.example.net" } },
      ),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeAllowlistDb([activeAdmin]),
        rateLimiter: new InMemoryRateLimiter(),
        createSupabaseClient: async () => makeFakeAuthClient(),
      },
    );

    expect(res.status).toBe(403);
  });

  it("enforces IP and email rate limits with 429 and Retry-After", async () => {
    const rateLimiter = new InMemoryRateLimiter();
    const authClient = makeFakeAuthClient({
      signInWithPassword: vi.fn(async () => ({
        data: { user: null },
        error: new Error("Invalid login credentials"),
      })),
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const deps = {
      getEnv: () => makeTestEnv(),
      getDb: () => makeFakeAllowlistDb([activeAdmin]),
      rateLimiter,
      createSupabaseClient: async () => authClient,
    };

    for (let i = 0; i < 5; i += 1) {
      const res = await handleAdminLoginPost(
        makeLoginRequest(
          { email: "admin@forum.example.ae", password: "WrongPassword123!" },
          { headers: { "x-forwarded-for": `198.51.100.${i + 10}` } },
        ),
        deps,
      );
      expect(res.status).toBe(401);
    }

    // 6th attempt for same normalized email exceeds ADMIN_LOGIN_EMAIL_POLICY (5 / 15m)
    const throttled = await handleAdminLoginPost(
      makeLoginRequest(
        { email: "  ADMIN@forum.example.ae ", password: "WrongPassword123!" },
        { headers: { "x-forwarded-for": "198.51.100.99" } },
      ),
      deps,
    );
    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers.get("retry-after"))).toBeGreaterThan(0);

    warnSpy.mockRestore();
  });

  it("returns generic 401 on invalid credentials, missing allowlist record, or inactive admin and signs out unauthorized sessions", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    // 1. Invalid Supabase credentials
    const badCredClient = makeFakeAuthClient({
      signInWithPassword: vi.fn(async () => ({
        data: { user: null },
        error: new Error("Invalid credentials"),
      })),
    });
    const badCredRes = await handleAdminLoginPost(
      makeLoginRequest({ email: "admin@forum.example.ae", password: "WrongPassword123!" }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeAllowlistDb([activeAdmin]),
        rateLimiter: new InMemoryRateLimiter(),
        createSupabaseClient: async () => badCredClient,
      },
    );
    expect(badCredRes.status).toBe(401);
    const badCredBody = (await badCredRes.json()) as { error: string };

    // 2. Authenticated Supabase user missing from admin_users
    const nonAdminClient = makeFakeAuthClient();
    const missingAllowlistRes = await handleAdminLoginPost(
      makeLoginRequest({ email: "nonadmin@forum.example.ae", password: "ValidPassword123!" }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeAllowlistDb([]),
        rateLimiter: new InMemoryRateLimiter(),
        createSupabaseClient: async () => nonAdminClient,
      },
    );
    expect(missingAllowlistRes.status).toBe(401);
    expect(nonAdminClient.auth.signOut).toHaveBeenCalledTimes(1);
    expect(await missingAllowlistRes.json()).toEqual({ success: false, error: badCredBody.error });

    // 3. Inactive admin_users record
    const inactiveClient = makeFakeAuthClient();
    const inactiveRes = await handleAdminLoginPost(
      makeLoginRequest({ email: "admin@forum.example.ae", password: "ValidPassword123!" }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeAllowlistDb([{ ...activeAdmin, isActive: false }]),
        rateLimiter: new InMemoryRateLimiter(),
        createSupabaseClient: async () => inactiveClient,
      },
    );
    expect(inactiveRes.status).toBe(401);
    expect(inactiveClient.auth.signOut).toHaveBeenCalledTimes(1);
    expect(await inactiveRes.json()).toEqual({ success: false, error: badCredBody.error });

    warnSpy.mockRestore();
  });

  it("normalizes email, authenticates active allowlisted admin without returning sensitive fields, and handles unexpected Supabase errors", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const okClient = makeFakeAuthClient();
    const okRes = await handleAdminLoginPost(
      makeLoginRequest({
        email: "  Admin@Forum.Example.AE ",
        password: "ValidPassword123!",
      }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeAllowlistDb([activeAdmin]),
        rateLimiter: new InMemoryRateLimiter(),
        createSupabaseClient: async () => okClient,
      },
    );

    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toContain("no-store");
    expect(okClient.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "admin@forum.example.ae",
      password: "ValidPassword123!",
    });
    expect(await okRes.json()).toEqual({ success: true });

    // Never log password or tokens
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain("ValidPassword123!");

    // Unexpected Supabase error fails closed with 503
    const throwingClient = makeFakeAuthClient({
      signInWithPassword: vi.fn(async () => {
        throw new Error("Upstream auth timeout");
      }),
    });
    const errRes = await handleAdminLoginPost(
      makeLoginRequest({ email: "admin@forum.example.ae", password: "ValidPassword123!" }),
      {
        getEnv: () => makeTestEnv(),
        getDb: () => makeFakeAllowlistDb([activeAdmin]),
        rateLimiter: new InMemoryRateLimiter(),
        createSupabaseClient: async () => throwingClient,
      },
    );
    expect(errRes.status).toBe(503);

    infoSpy.mockRestore();
    errorSpy.mockRestore();
  });
});

describe("POST /api/admin/auth/logout", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates origin, signs out cleanly, stays resilient on expired session, and handles unexpected errors", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const badOrigin = await handleAdminLogoutPost(
      makeLogoutRequest({ origin: "https://evil.example.net" }),
      { getEnv: () => makeTestEnv(), createSupabaseClient: async () => makeFakeAuthClient() },
    );
    expect(badOrigin.status).toBe(403);

    const okClient = makeFakeAuthClient();
    const okRes = await handleAdminLogoutPost(makeLogoutRequest(), {
      getEnv: () => makeTestEnv(),
      createSupabaseClient: async () => okClient,
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toContain("no-store");
    expect(okClient.auth.signOut).toHaveBeenCalledTimes(1);

    // Expired/missing session returns { error } from signOut -> still returns safe 200
    const expiredClient = makeFakeAuthClient({
      signOut: vi.fn(async () => ({ error: new Error("Auth session missing!") })),
    });
    const expiredRes = await handleAdminLogoutPost(makeLogoutRequest(), {
      getEnv: () => makeTestEnv(),
      createSupabaseClient: async () => expiredClient,
    });
    expect(expiredRes.status).toBe(200);

    // Unexpected exception -> 500 safe error
    const crashClient = makeFakeAuthClient({
      signOut: vi.fn(async () => {
        throw new Error("unexpected");
      }),
    });
    const crashRes = await handleAdminLogoutPost(makeLogoutRequest(), {
      getEnv: () => makeTestEnv(),
      createSupabaseClient: async () => crashClient,
    });
    expect(crashRes.status).toBe(500);

    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });
});

describe("admin session middleware", () => {
  it("scopes matcher strictly to /admin/* and /api/admin/* so public routes and static assets remain unaffected", () => {
    expect(middlewareConfig.matcher).toEqual(["/admin/:path*", "/api/admin/:path*"]);
  });

  it("redirects unauthenticated /admin pages to /admin/login without creating a redirect loop on /admin/login", async () => {
    const env = makeTestEnv();

    const adminReq = new NextRequest("https://forum.example.ae/admin");
    const adminRes = await handleAdminMiddleware(adminReq, {
      getEnv: () => env,
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user: null }, error: null }) },
      }),
    });
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get("location")).toBe("https://forum.example.ae/admin/login");
    expect(adminRes.headers.get("cache-control")).toContain("no-store");

    // /admin/login must NOT redirect to itself
    const loginPageReq = new NextRequest("https://forum.example.ae/admin/login");
    const loginPageRes = await handleAdminMiddleware(loginPageReq, {
      getEnv: () => env,
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user: null }, error: null }) },
      }),
    });
    expect(loginPageRes.status).toBe(200);
    expect(loginPageRes.headers.get("location")).toBeNull();
  });

  it("returns 401 JSON (never HTML redirect) for unauthenticated /api/admin/* while allowing auth endpoints through", async () => {
    const env = makeTestEnv();

    const apiReq = new NextRequest("https://forum.example.ae/api/admin/registrations");
    const apiRes = await handleAdminMiddleware(apiReq, {
      getEnv: () => env,
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user: null }, error: new Error("expired") }) },
      }),
    });
    expect(apiRes.status).toBe(401);
    expect(await apiRes.json()).toEqual({ success: false, error: "Authentication required." });

    const loginApiReq = new NextRequest("https://forum.example.ae/api/admin/auth/login", {
      method: "POST",
    });
    const loginApiRes = await handleAdminMiddleware(loginApiReq, {
      getEnv: () => env,
    });
    expect(loginApiRes.status).toBe(200);
  });

  it("propagates refreshed HttpOnly/SameSite/Secure session cookies onto response and request", async () => {
    const env = makeTestEnv({ NODE_ENV: "production" });
    const req = new NextRequest("https://forum.example.ae/admin");

    const res = await handleAdminMiddleware(req, {
      getEnv: () => env,
      createClient: (_request, onCookiesSet) => ({
        auth: {
          getUser: async () => {
            onCookiesSet([
              {
                name: "sb-test-auth-token",
                value: "refreshed-session",
                options: { httpOnly: false, secure: false, path: "/" },
              },
            ]);
            return { data: { user: { id: activeAdmin.id } }, error: null };
          },
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const setCookieHeader = res.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("sb-test-auth-token=refreshed-session");
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("Secure");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=lax");
  });
});
