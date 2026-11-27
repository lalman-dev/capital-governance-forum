import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminUserRow } from "@/db/schema";
import { resetServerEnvCacheForTests } from "@/lib/env";

const mockCookieStore = {
  getAll: vi.fn(() => []),
  set: vi.fn(),
};

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
}));

const mockGetUser = vi.fn();
vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url: string, _key: string, opts: {
    cookieOptions?: Record<string, unknown>;
    cookies: {
      setAll: (items: Array<{ name: string; value: string; options: Record<string, unknown> }>) => void;
    };
  }) => ({
    __capturedCookieOptions: opts.cookieOptions,
    __triggerSetAll: opts.cookies.setAll,
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

const mockDbSelectLimit = vi.fn();
const mockGetDb = vi.fn();
vi.mock("@/db", () => ({
  getDb: () => mockGetDb(),
}));

import {
  AdminAuthError,
  evaluateAdminAuthorization,
  requireAdminSession,
} from "@/lib/auth/admin";
import {
  createSupabaseServerClient,
  getAdminAuthCookieOptions,
  SupabaseAuthNotConfiguredError,
} from "@/lib/auth/supabase-server";

const activeReviewer: AdminUserRow = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "reviewer@forum.ae",
  fullName: "Programme Reviewer",
  role: "reviewer",
  isActive: true,
  createdAt: new Date("2026-11-26T00:00:00Z"),
  updatedAt: new Date("2026-11-26T00:00:00Z"),
};

const activeSuperAdmin: AdminUserRow = {
  ...activeReviewer,
  id: "22222222-2222-4222-8222-222222222222",
  email: "director@forum.ae",
  role: "super_admin",
};

describe("server-side admin authorization boundaries", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    resetServerEnvCacheForTests();
  });

  it("fails closed with 401 when caller is unauthenticated", () => {
    expect(() => evaluateAdminAuthorization(null, activeReviewer)).toThrowError(AdminAuthError);

    try {
      evaluateAdminAuthorization(undefined, activeReviewer);
    } catch (error) {
      expect(error).toBeInstanceOf(AdminAuthError);
      expect((error as AdminAuthError).httpStatus).toBe(401);
      expect((error as AdminAuthError).code).toBe("UNAUTHENTICATED");
    }
  });

  it("fails closed with 403 when user has no admin_users grant or is deactivated", () => {
    try {
      evaluateAdminAuthorization("some-auth-user", null);
      expect.unreachable();
    } catch (error) {
      expect((error as AdminAuthError).httpStatus).toBe(403);
      expect((error as AdminAuthError).code).toBe("FORBIDDEN");
    }

    try {
      evaluateAdminAuthorization(activeReviewer.id, { ...activeReviewer, isActive: false });
      expect.unreachable();
    } catch (error) {
      expect((error as AdminAuthError).httpStatus).toBe(403);
    }
  });

  it("enforces role restrictions and grants authorized active admins", () => {
    try {
      evaluateAdminAuthorization(activeReviewer.id, activeReviewer, {
        allowedRoles: ["super_admin"],
      });
      expect.unreachable();
    } catch (error) {
      expect((error as AdminAuthError).httpStatus).toBe(403);
      expect((error as AdminAuthError).code).toBe("FORBIDDEN");
    }

    const ctx = evaluateAdminAuthorization(activeSuperAdmin.id, activeSuperAdmin, {
      allowedRoles: ["super_admin", "reviewer"],
    });
    expect(ctx.adminUser.role).toBe("super_admin");
  });
});

describe("Supabase server auth cookie hardening and requireAdminSession()", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    resetServerEnvCacheForTests();
  });

  it("enforces HttpOnly, SameSite=Lax, Path=/, and Secure in production on auth cookies", async () => {
    expect(getAdminAuthCookieOptions("production")).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
    });
    expect(getAdminAuthCookieOptions("development")).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: false,
    });

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test-key");
    resetServerEnvCacheForTests();

    const client = (await createSupabaseServerClient()) as unknown as {
      __capturedCookieOptions: Record<string, unknown>;
      __triggerSetAll: (items: Array<{ name: string; value: string; options: Record<string, unknown> }>) => void;
    };

    expect(client.__capturedCookieOptions).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
    });

    // Even if @supabase/ssr attempts httpOnly: false or secure: false, setAll overrides safely
    client.__triggerSetAll([
      {
        name: "sb-test-auth-token",
        value: "opaque",
        options: { httpOnly: false, secure: false, sameSite: "strict", path: "/custom" },
      },
    ]);

    expect(mockCookieStore.set).toHaveBeenCalledWith("sb-test-auth-token", "opaque", {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
    });
  });

  it("fails closed with AUTH_NOT_CONFIGURED (503) when Supabase Auth env vars are absent", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    resetServerEnvCacheForTests();

    await expect(createSupabaseServerClient()).rejects.toThrow(SupabaseAuthNotConfiguredError);

    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "AUTH_NOT_CONFIGURED",
      httpStatus: 503,
    });
  });

  it("rejects unauthenticated callers, unexpected auth exceptions, and DB failures cleanly", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test-key");
    resetServerEnvCacheForTests();

    // 1. Auth error / null user
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: new Error("invalid jwt") });
    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      httpStatus: 401,
    });

    // 2. Unexpected exception thrown by getUser()
    mockGetUser.mockRejectedValueOnce(new Error("network failure"));
    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      httpStatus: 401,
    });

    // 3. DB unconfigured
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: activeSuperAdmin.id } }, error: null });
    mockGetDb.mockReturnValueOnce(null);
    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "DB_UNAVAILABLE",
      httpStatus: 503,
    });

    // 4. DB query throws unexpectedly
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: activeSuperAdmin.id } }, error: null });
    mockDbSelectLimit.mockRejectedValueOnce(new Error("connection dropped"));
    mockGetDb.mockReturnValueOnce({
      select: () => ({ from: () => ({ where: () => ({ limit: mockDbSelectLimit }) }) }),
    });
    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "DB_UNAVAILABLE",
      httpStatus: 503,
    });

    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("enforces missing record, inactive admin, role restriction, and grants valid active admin end-to-end", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test-key");
    resetServerEnvCacheForTests();

    mockGetDb.mockReturnValue({
      select: () => ({ from: () => ({ where: () => ({ limit: mockDbSelectLimit }) }) }),
    });

    // Missing admin_users record
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: "missing-uuid" } }, error: null });
    mockDbSelectLimit.mockResolvedValueOnce([]);
    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "FORBIDDEN",
      httpStatus: 403,
    });

    // Inactive admin
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: activeReviewer.id } }, error: null });
    mockDbSelectLimit.mockResolvedValueOnce([{ ...activeReviewer, isActive: false }]);
    await expect(requireAdminSession()).rejects.toMatchObject({
      code: "FORBIDDEN",
      httpStatus: 403,
    });

    // Reviewer blocked from super_admin-only route
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: activeReviewer.id } }, error: null });
    mockDbSelectLimit.mockResolvedValueOnce([activeReviewer]);
    await expect(requireAdminSession({ allowedRoles: ["super_admin"] })).rejects.toMatchObject({
      code: "FORBIDDEN",
      httpStatus: 403,
    });

    // Authorized active super_admin succeeds
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: activeSuperAdmin.id } }, error: null });
    mockDbSelectLimit.mockResolvedValueOnce([activeSuperAdmin]);
    const session = await requireAdminSession({ allowedRoles: ["super_admin"] });
    expect(session.authUserId).toBe(activeSuperAdmin.id);
    expect(session.adminUser).toEqual(activeSuperAdmin);

    warnSpy.mockRestore();
  });
});
