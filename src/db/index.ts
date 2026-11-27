import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "@/db/schema";
import { getServerEnv } from "@/lib/env";

type DatabaseInstance = PostgresJsDatabase<typeof schema>;

declare global {
  var __cgfPgClient: Sql | undefined;
  var __cgfDb: DatabaseInstance | undefined;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Ensures TLS is enforced for remote (e.g., Supabase) connections even if `?sslmode=require`
 * is omitted from `DATABASE_URL`, while preserving stricter URL modes like `verify-full`
 * and local non-TLS loopback test databases.
 */
function resolvePostgresSslOption(databaseUrl: string): "require" | undefined {
  try {
    const parsed = new URL(databaseUrl);
    const hostname = parsed.hostname.toLowerCase();
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();

    if (sslMode === "verify-full") {
      return undefined;
    }

    if (!LOOPBACK_HOSTS.has(hostname)) {
      return "require";
    }

    return sslMode === "require" ? "require" : undefined;
  } catch {
    return "require";
  }
}

/**
 * Returns the singleton Drizzle PostgreSQL client when DATABASE_URL is configured.
 * Returns null if DATABASE_URL is not yet set in the current environment.
 */
export function getDb(): DatabaseInstance | null {
  const { DATABASE_URL, NODE_ENV } = getServerEnv();
  if (!DATABASE_URL) {
    return null;
  }

  if (!globalThis.__cgfPgClient) {
    const ssl = resolvePostgresSslOption(DATABASE_URL);
    globalThis.__cgfPgClient = postgres(DATABASE_URL, {
      prepare: false, // Required for Supabase PgBouncer transaction poolers
      fetch_types: false, // Schema uses no PG array columns; saves cold-connect type query
      ...(ssl ? { ssl } : {}),
      max: NODE_ENV === "production" ? 5 : 3, // Conservative per-process pool for Supabase Nano / serverless
      idle_timeout: 20,
      connect_timeout: 15,
    });
  }

  if (!globalThis.__cgfDb) {
    globalThis.__cgfDb = drizzle(globalThis.__cgfPgClient, { schema });
  }

  return globalThis.__cgfDb;
}

export type DatabaseHealthResult =
  | { status: "not_configured" }
  | { status: "connected"; latencyMs: number }
  | { status: "error"; message: string };

export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  const db = getDb();
  if (!db) {
    return { status: "not_configured" };
  }

  const startedAt = performance.now();
  try {
    await db.execute(sql`SELECT 1`);
    return {
      status: "connected",
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Database connectivity check failed",
    };
  }
}
