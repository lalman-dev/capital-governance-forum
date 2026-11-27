import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  AdminAuthError,
  requireAdminSession,
  type AuthenticatedAdminContext,
  type AuthorizeAdminOptions,
} from "@/lib/auth/admin";
import {
  dispatchEmailOutboxJobById,
  POST_COMMIT_DISPATCH_TIMEOUT_MS,
  type EmailOutboxDispatchDeps,
} from "@/lib/email/outbox";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  adminRegistrationStatusUpdateSchema,
  buildRegistrationsCsvContent,
  isValidUuid,
  parseAdminExportQuery,
  parseAdminListQuery,
  queryAdminRegistrationDetail,
  queryAdminRegistrationsExport,
  queryAdminRegistrationsList,
  toAdminAuditLogEntryDto,
  toAdminRegistrationDetailDto,
  toAdminRegistrationListItemDto,
  type AdminRegistrationDbClient,
} from "@/lib/registration/admin-queries";
import {
  ConcurrentRegistrationUpdateError,
  InvalidStatusTransitionError,
  RegistrationNotFoundError,
  transitionRegistrationStatus,
} from "@/lib/registration/lifecycle";
import { verifySameOrigin } from "@/lib/security/origin";

export const MAX_ADMIN_STATUS_BODY_BYTES = 8 * 1024;

const ADMIN_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
} as const;

export interface AdminRegistrationsApiDeps {
  requireAdminSession?: (
    options?: AuthorizeAdminOptions,
  ) => Promise<AuthenticatedAdminContext>;
  getDb?: () => AdminRegistrationDbClient | null;
  getEnv?: () => ServerEnv;
  verifyOrigin?: (request: Request, siteUrl?: string) => boolean;
  transitionStatus?: typeof transitionRegistrationStatus;
  dispatchOutboxJob?: (
    db: unknown,
    outboxId: string,
    deps?: EmailOutboxDispatchDeps,
  ) => Promise<unknown>;
  now?: () => Date;
}

function adminJson(
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      ...ADMIN_NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

function hasJsonContentType(request: Request): boolean {
  const raw = request.headers.get("content-type");
  if (!raw) return false;
  const mediaType = raw.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

function mapAuthErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AdminAuthError) {
    return adminJson({ success: false, error: error.message }, error.httpStatus);
  }
  return null;
}

async function authenticateAdmin(
  deps: AdminRegistrationsApiDeps,
  options?: AuthorizeAdminOptions,
): Promise<{ admin: AuthenticatedAdminContext } | { response: NextResponse }> {
  const authFn = deps.requireAdminSession ?? requireAdminSession;
  try {
    const admin = await authFn(options);
    return { admin };
  } catch (error) {
    const authResponse = mapAuthErrorResponse(error);
    if (authResponse) {
      return { response: authResponse };
    }
    logger.error("Unexpected exception during admin session authorization", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      response: adminJson(
        {
          success: false,
          error: "Administrator authorization is temporarily unavailable.",
        },
        503,
      ),
    };
  }
}

function getValidatedDb(
  deps: AdminRegistrationsApiDeps,
): { db: AdminRegistrationDbClient } | { response: NextResponse } {
  const db = (deps.getDb ?? getDb)();
  if (!db) {
    logger.error("Admin registration endpoint failed: database is not configured.");
    return {
      response: adminJson(
        {
          success: false,
          error: "Database service is temporarily unavailable.",
        },
        503,
      ),
    };
  }
  return { db };
}

function parseRequestUrl(request: Request): URL | null {
  try {
    return new URL(request.url);
  } catch {
    return null;
  }
}

/**
 * GET /api/admin/registrations
 * Returns paginated, filtered, deterministically ordered registration summaries
 * for active `reviewer` or `super_admin` administrators.
 */
export async function handleAdminRegistrationsListGet(
  request: Request,
  deps: AdminRegistrationsApiDeps = {},
): Promise<NextResponse> {
  const authResult = await authenticateAdmin(deps);
  if ("response" in authResult) {
    return authResult.response;
  }

  const url = parseRequestUrl(request);
  const parsedQuery = url ? parseAdminListQuery(url) : null;
  if (!parsedQuery) {
    return adminJson({ success: false, error: "Invalid query parameters." }, 400);
  }

  const dbResult = getValidatedDb(deps);
  if ("response" in dbResult) {
    return dbResult.response;
  }

  try {
    const result = await queryAdminRegistrationsList(dbResult.db, parsedQuery);
    const totalPages =
      result.totalItems === 0
        ? 0
        : Math.ceil(result.totalItems / parsedQuery.pageSize);

    return adminJson(
      {
        success: true,
        data: result.items.map(toAdminRegistrationListItemDto),
        pagination: {
          page: parsedQuery.page,
          pageSize: parsedQuery.pageSize,
          totalItems: result.totalItems,
          totalPages,
        },
        filters: {
          status: parsedQuery.status ?? null,
          search: parsedQuery.search ?? null,
          sortBy: parsedQuery.sortBy,
          sortOrder: parsedQuery.sortOrder,
        },
      },
      200,
    );
  } catch (error) {
    logger.error("Failed to list registrations for admin", {
      adminUserId: authResult.admin.adminUser.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Unable to load registrations.",
      },
      500,
    );
  }
}

/**
 * GET /api/admin/registrations/[id]
 * Returns a single registration review record plus bounded audit history.
 */
export async function handleAdminRegistrationDetailGet(
  _request: Request,
  registrationId: string,
  deps: AdminRegistrationsApiDeps = {},
): Promise<NextResponse> {
  const authResult = await authenticateAdmin(deps);
  if ("response" in authResult) {
    return authResult.response;
  }

  if (!isValidUuid(registrationId)) {
    return adminJson(
      { success: false, error: "Invalid registration identifier." },
      400,
    );
  }

  const dbResult = getValidatedDb(deps);
  if ("response" in dbResult) {
    return dbResult.response;
  }

  try {
    const detail = await queryAdminRegistrationDetail(
      dbResult.db,
      registrationId,
    );
    if (!detail) {
      return adminJson({ success: false, error: "Registration not found." }, 404);
    }

    return adminJson(
      {
        success: true,
        data: {
          registration: toAdminRegistrationDetailDto(detail.registration),
          auditLogs: detail.auditLogs.map(toAdminAuditLogEntryDto),
        },
      },
      200,
    );
  } catch (error) {
    logger.error("Failed to load registration detail for admin", {
      adminUserId: authResult.admin.adminUser.id,
      registrationId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Unable to load registration details.",
      },
      500,
    );
  }
}

/**
 * PATCH /api/admin/registrations/[id]/status
 * Transitions a registration to `approved` or `declined` via `transitionRegistrationStatus()`,
 * binding `actorAdminId` strictly from the verified admin session.
 */
export async function handleAdminRegistrationStatusPatch(
  request: Request,
  registrationId: string,
  deps: AdminRegistrationsApiDeps = {},
): Promise<NextResponse> {
  const authResult = await authenticateAdmin(deps);
  if ("response" in authResult) {
    return authResult.response;
  }

  const env = (deps.getEnv ?? getServerEnv)();
  const checkOrigin = deps.verifyOrigin ?? verifySameOrigin;
  if (!checkOrigin(request, env.NEXT_PUBLIC_SITE_URL)) {
    return adminJson(
      { success: false, error: "Request origin is not permitted." },
      403,
    );
  }

  if (!isValidUuid(registrationId)) {
    return adminJson(
      { success: false, error: "Invalid registration identifier." },
      400,
    );
  }

  if (!hasJsonContentType(request)) {
    return adminJson(
      { success: false, error: "Content-Type must be application/json." },
      400,
    );
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLen = Number(declaredLength);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_ADMIN_STATUS_BODY_BYTES) {
      return adminJson(
        { success: false, error: "Request payload is too large." },
        400,
      );
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return adminJson(
      { success: false, error: "Unable to read request body." },
      400,
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_ADMIN_STATUS_BODY_BYTES) {
    return adminJson(
      { success: false, error: "Request payload is too large." },
      400,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return adminJson(
      { success: false, error: "Invalid JSON request body." },
      400,
    );
  }

  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    return adminJson(
      { success: false, error: "Request body must be a JSON object." },
      400,
    );
  }

  const parsedBody = adminRegistrationStatusUpdateSchema.safeParse(parsedJson);
  if (!parsedBody.success) {
    return adminJson(
      {
        success: false,
        error: "Invalid status update payload.",
      },
      400,
    );
  }

  const dbResult = getValidatedDb(deps);
  if ("response" in dbResult) {
    return dbResult.response;
  }

  const runTransition = deps.transitionStatus ?? transitionRegistrationStatus;

  try {
    let enqueuedOutboxId: string | null = null;
    const updated = await runTransition(dbResult.db, {
      registrationId,
      targetStatus: parsedBody.data.status,
      actorAdminId: authResult.admin.adminUser.id,
      onOutboxEnqueued: (outboxId) => {
        enqueuedOutboxId = outboxId;
      },
      ...(parsedBody.data.internalNotes !== undefined
        ? { internalNotes: parsedBody.data.internalNotes }
        : {}),
    });

    logger.info("Admin registration status updated", {
      adminUserId: authResult.admin.adminUser.id,
      role: authResult.admin.adminUser.role,
      registrationId: updated.id,
      newStatus: updated.status,
    });

    if (enqueuedOutboxId && updated.status === "approved") {
      const runDispatch = deps.dispatchOutboxJob ?? dispatchEmailOutboxJobById;
      try {
        await runDispatch(dbResult.db, enqueuedOutboxId, {
          getEnv: () => env,
          timeoutMs: POST_COMMIT_DISPATCH_TIMEOUT_MS,
        });
      } catch (dispatchError) {
        logger.error("Post-commit seat confirmation dispatch threw unexpectedly", {
          registrationId: updated.id,
          outboxId: enqueuedOutboxId,
          errorName: dispatchError instanceof Error ? dispatchError.name : "UnknownError",
        });
      }
    }

    return adminJson(
      {
        success: true,
        data: {
          registration: toAdminRegistrationDetailDto(updated),
        },
      },
      200,
    );
  } catch (error) {
    if (error instanceof RegistrationNotFoundError) {
      return adminJson({ success: false, error: "Registration not found." }, 404);
    }
    if (error instanceof InvalidStatusTransitionError) {
      return adminJson(
        {
          success: false,
          error:
            "Requested status transition is not permitted for the current registration status.",
        },
        409,
      );
    }
    if (error instanceof ConcurrentRegistrationUpdateError) {
      return adminJson(
        {
          success: false,
          error:
            "Registration status changed concurrently; please refresh and retry.",
        },
        409,
      );
    }

    logger.error("Failed to update registration status", {
      adminUserId: authResult.admin.adminUser.id,
      registrationId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Unable to update registration status.",
      },
      500,
    );
  }
}

/**
 * GET /api/admin/registrations/export
 * `super_admin`-only bounded CSV export using formula-injection neutralization
 * and non-cacheable download headers.
 *
 * Audit note: `registration_audit_logs.registration_id` is `NOT NULL` with a foreign
 * key to `registrations(id)`, so table-wide export events are recorded in structured
 * PII-free application logs rather than fabricating a per-registration audit row.
 */
export async function handleAdminRegistrationsExportGet(
  request: Request,
  deps: AdminRegistrationsApiDeps = {},
): Promise<NextResponse> {
  const authResult = await authenticateAdmin(deps, {
    allowedRoles: ["super_admin"],
  });
  if ("response" in authResult) {
    return authResult.response;
  }

  const url = parseRequestUrl(request);
  const parsedQuery = url ? parseAdminExportQuery(url) : null;
  if (!parsedQuery) {
    return adminJson({ success: false, error: "Invalid query parameters." }, 400);
  }

  const dbResult = getValidatedDb(deps);
  if ("response" in dbResult) {
    return dbResult.response;
  }

  try {
    const result = await queryAdminRegistrationsExport(dbResult.db, parsedQuery);
    const csvBody = buildRegistrationsCsvContent(result.rows);
    const exportDate = (deps.now ? deps.now() : new Date())
      .toISOString()
      .slice(0, 10);

    logger.info("Admin registration CSV export generated", {
      adminUserId: authResult.admin.adminUser.id,
      role: authResult.admin.adminUser.role,
      rowCount: result.rows.length,
      hasMore: result.hasMore,
      page: parsedQuery.page,
      pageSize: parsedQuery.pageSize,
      hasStatusFilter: Boolean(parsedQuery.status),
      hasSearchFilter: Boolean(parsedQuery.search),
    });

    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        ...ADMIN_NO_STORE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cgf-registrations-export-${exportDate}.csv"`,
        "X-Export-Row-Count": String(result.rows.length),
        "X-Export-Has-More": result.hasMore ? "true" : "false",
      },
    });
  } catch (error) {
    logger.error("Failed to generate admin registration CSV export", {
      adminUserId: authResult.admin.adminUser.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return adminJson(
      {
        success: false,
        error: "Unable to export registrations.",
      },
      500,
    );
  }
}
