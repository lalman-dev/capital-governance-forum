import { z } from "zod";

const emptyToUndefined = (value: unknown) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());
const optionalNonEmpty = z.preprocess(emptyToUndefined, z.string().min(1).optional());
const optionalEmail = z.preprocess(emptyToUndefined, z.string().email().optional());
const optionalSecret = z.preprocess(
  emptyToUndefined,
  z.string().min(32, "Security secrets must be at least 32 characters").optional(),
);

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SITE_URL: optionalUrl.default("http://localhost:3000"),
  DATABASE_URL: optionalNonEmpty,
  DIRECT_DATABASE_URL: optionalNonEmpty,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmpty,
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmpty,
  IP_HASH_SECRET: optionalSecret,
  FORM_TOKEN_SECRET: optionalSecret,
  RESEND_API_KEY: optionalNonEmpty,
  GEMINI_API_KEY: optionalNonEmpty,
  EMAIL_FROM: optionalEmail,
  CRON_SECRET: optionalSecret,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export interface ServiceConfigurationStatus {
  database: boolean;
  supabaseAuth: boolean;
  email: boolean;
  securitySecrets: boolean;
}

/**
 * Parses and validates environment variables from the provided source (defaults to process.env).
 * Throws a structured Error if any supplied variable fails validation.
 */
export function parseServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${formatted}`);
  }
  return parsed.data;
}

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = parseServerEnv(process.env);
  }
  return cachedEnv;
}

export function resetServerEnvCacheForTests(): void {
  cachedEnv = null;
}

export function getServiceConfigurationStatus(env: ServerEnv = getServerEnv()): ServiceConfigurationStatus {
  return {
    database: Boolean(env.DATABASE_URL),
    supabaseAuth: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    email: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
    securitySecrets: Boolean(env.IP_HASH_SECRET && env.FORM_TOKEN_SECRET),
  };
}
