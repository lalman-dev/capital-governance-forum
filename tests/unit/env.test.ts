import { describe, expect, it } from "vitest";
import { getServiceConfigurationStatus, parseServerEnv } from "@/lib/env";

describe("server environment validation", () => {
  it("parses minimal defaults safely when optional services are not configured", () => {
    const env = parseServerEnv({
      NODE_ENV: "test",
    });

    expect(env.NODE_ENV).toBe("test");
    expect(env.NEXT_PUBLIC_SITE_URL).toBe("http://localhost:3000");

    const flags = getServiceConfigurationStatus(env);
    expect(flags).toEqual({
      database: false,
      supabaseAuth: false,
      email: false,
      securitySecrets: false,
    });
  });

  it("treats empty string env values as unconfigured", () => {
    const env = parseServerEnv({
      NODE_ENV: "development",
      DATABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "   ",
      RESEND_API_KEY: "",
    });

    const flags = getServiceConfigurationStatus(env);
    expect(flags.database).toBe(false);
    expect(flags.supabaseAuth).toBe(false);
    expect(flags.email).toBe(false);
  });

  it("rejects short security secrets and malformed URLs", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        IP_HASH_SECRET: "too-short",
      }),
    ).toThrow(/Invalid server environment configuration/);

    expect(() =>
      parseServerEnv({
        NODE_ENV: "development",
        NEXT_PUBLIC_SUPABASE_URL: "not-a-valid-url",
      }),
    ).toThrow(/Invalid server environment configuration/);

    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        CRON_SECRET: "too-short-cron-secret",
      }),
    ).toThrow(/Invalid server environment configuration/);
  });

  it("marks services configured when valid credentials are present", () => {
    const secret = "a".repeat(32);
    const env = parseServerEnv({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://forum.example.ae",
      DATABASE_URL: "postgres://user:pass@localhost:5432/cgf",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-value",
      IP_HASH_SECRET: secret,
      FORM_TOKEN_SECRET: secret,
      RESEND_API_KEY: "re_test_123456",
      EMAIL_FROM: "forum@example.ae",
    });

    expect(getServiceConfigurationStatus(env)).toEqual({
      database: true,
      supabaseAuth: true,
      email: true,
      securitySecrets: true,
    });
  });
});
