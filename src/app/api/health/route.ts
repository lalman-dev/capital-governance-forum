import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/db";
import { getServiceConfigurationStatus } from "@/lib/env";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const configStatus = getServiceConfigurationStatus();
  const dbHealth = await checkDatabaseHealth();

  if (dbHealth.status === "error") {
    logger.error("Health check failed during database probe", {
      message: dbHealth.message,
    });
  }

  const isHealthy = dbHealth.status !== "error";

  return NextResponse.json(
    {
      status: isHealthy ? "ok" : "degraded",
      service: "capital-governance-forum-uae",
      timestamp: new Date().toISOString(),
      checks: {
        database: dbHealth.status,
        ...(dbHealth.status === "connected" ? { databaseLatencyMs: dbHealth.latencyMs } : {}),
        supabaseAuth: configStatus.supabaseAuth ? "configured" : "not_configured",
        email: configStatus.email ? "configured" : "not_configured",
      },
    },
    {
      status: isHealthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    },
  );
}
