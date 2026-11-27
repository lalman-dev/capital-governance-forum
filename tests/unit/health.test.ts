import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { resetServerEnvCacheForTests } from "@/lib/env";

describe("GET /api/health", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetServerEnvCacheForTests();
  });

  it("reports explicit unconfigured dependency states when credentials are not yet supplied", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    resetServerEnvCacheForTests();

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");

    const body = (await response.json()) as {
      status: string;
      checks: { database: string; supabaseAuth: string; email: string };
    };

    expect(body.status).toBe("ok");
    expect(body.checks.database).toBe("not_configured");
    expect(body.checks.supabaseAuth).toBe("not_configured");
    expect(body.checks.email).toBe("not_configured");
  });
});
