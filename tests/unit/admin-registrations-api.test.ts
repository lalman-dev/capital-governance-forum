import { afterEach, describe, expect, it, vi } from "vitest";
import {
  emailOutbox,
  registrationAuditLogs,
  type AdminUserRow,
  type RegistrationAuditLogRow,
  type RegistrationRow,
} from "@/db/schema";
import {
  AdminAuthError,
  type AuthenticatedAdminContext,
  type AuthorizeAdminOptions,
} from "@/lib/auth/admin";
import type { ServerEnv } from "@/lib/env";
import {
  handleAdminRegistrationDetailGet,
  handleAdminRegistrationStatusPatch,
  handleAdminRegistrationsExportGet,
  handleAdminRegistrationsListGet,
  MAX_ADMIN_STATUS_BODY_BYTES,
} from "@/lib/registration/admin-api";
import {
  ADMIN_EXPORT_DEFAULT_PAGE_SIZE,
  ADMIN_LIST_DEFAULT_PAGE_SIZE,
  escapeSqlLikePattern,
  type AdminRegistrationDbClient,
  type SelectedAuditLogRow,
  type SelectedDetailRegistrationRow,
  type SelectedExportRegistrationRow,
  type SelectedListRegistrationRow,
} from "@/lib/registration/admin-queries";
import { transitionRegistrationStatus } from "@/lib/registration/lifecycle";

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

const reviewerAdmin: AdminUserRow = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "reviewer@forum.example.ae",
  fullName: "Panel Reviewer",
  role: "reviewer",
  isActive: true,
  createdAt: new Date("2026-11-26T00:00:00Z"),
  updatedAt: new Date("2026-11-26T00:00:00Z"),
};

const superAdmin: AdminUserRow = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "director@forum.example.ae",
  fullName: "Forum Director",
  role: "super_admin",
  isActive: true,
  createdAt: new Date("2026-11-26T00:00:00Z"),
  updatedAt: new Date("2026-11-26T00:00:00Z"),
};

function makeAdminSessionFn(admin: AdminUserRow | null) {
  return vi.fn(async (options?: AuthorizeAdminOptions): Promise<AuthenticatedAdminContext> => {
    if (!admin) {
      throw new AdminAuthError("UNAUTHENTICATED", "Valid administrator session required.");
    }
    if (!admin.isActive) {
      throw new AdminAuthError(
        "FORBIDDEN",
        "Authenticated user does not hold an active administrator grant.",
      );
    }
    if (options?.allowedRoles && !options.allowedRoles.includes(admin.role)) {
      throw new AdminAuthError(
        "FORBIDDEN",
        "Administrator role lacks permission for this operation.",
      );
    }
    return { authUserId: admin.id, adminUser: admin };
  });
}

const SAMPLE_REG_ID = "33333333-3333-4333-8333-333333333333";

const sampleFullRegistrationRow: RegistrationRow = {
  id: SAMPLE_REG_ID,
  referenceCode: "CGF-26-8K4P9W2M",
  firstName: "Amina",
  lastName: "Al Mansoori",
  email: "amina@institution.ae",
  emailNormalized: "amina@institution.ae",
  phoneCountryCode: "+971",
  phone: "50 123 4567",
  organization: "Emirates Energy Authority",
  jobTitle: "Chief Investment Officer",
  country: "United Arab Emirates",
  industry: "Energy & Utilities",
  status: "pending_review",
  privacyConsent: true,
  privacyPolicyVersion: "v1.0",
  consentRecordedAt: new Date("2026-11-26T10:00:00Z"),
  ipHash: "secret-ip-hash-must-not-leak",
  userAgentSummary: "Mozilla/5.0 Secret UA Metadata",
  internalNotes: "Initial screening note",
  reviewedByAdminId: null,
  reviewedAt: null,
  createdAt: new Date("2026-11-26T10:00:00Z"),
  updatedAt: new Date("2026-11-26T10:00:00Z"),
};

const sampleAuditLogRow: RegistrationAuditLogRow = {
  id: "44444444-4444-4444-8444-444444444444",
  registrationId: SAMPLE_REG_ID,
  actorAdminId: null,
  actorType: "applicant",
  action: "registration_submitted",
  previousStatus: null,
  newStatus: "pending_review",
  metadata: { source: "public_api", country: "United Arab Emirates" },
  createdAt: new Date("2026-11-26T10:00:00Z"),
};

interface QuerySpyCalls {
  selectFields: Array<Record<string, unknown> | undefined>;
  limits: number[];
  offsets: number[];
  orderByCalls: number;
}

function makeMockQueryDb(config: {
  totalItems?: number;
  listRows?: SelectedListRegistrationRow[];
  detailRows?: SelectedDetailRegistrationRow[];
  auditRows?: SelectedAuditLogRow[];
  exportRows?: SelectedExportRegistrationRow[];
  throwOnSelect?: Error;
  txImpl?: AdminRegistrationDbClient["transaction"];
}): { db: AdminRegistrationDbClient; spies: QuerySpyCalls } {
  const spies: QuerySpyCalls = {
    selectFields: [],
    limits: [],
    offsets: [],
    orderByCalls: 0,
  };

  const db: AdminRegistrationDbClient = {
    select: (fields?: Record<string, unknown>) => {
      spies.selectFields.push(fields);
      const isCount = Boolean(fields && "total" in fields);
      const isAudit = Boolean(fields && "actorType" in fields);
      const isDetail = Boolean(fields && "privacyConsent" in fields && "internalNotes" in fields);
      const isExport = Boolean(fields && "privacyConsent" in fields && !("id" in fields));

      const resolveRows = () => {
        if (config.throwOnSelect) {
          return Promise.reject(config.throwOnSelect);
        }
        if (isCount) {
          return Promise.resolve([{ total: config.totalItems ?? 0 }]);
        }
        if (isAudit) {
          return Promise.resolve(config.auditRows ?? []);
        }
        if (isDetail) {
          return Promise.resolve(config.detailRows ?? []);
        }
        if (isExport) {
          return Promise.resolve(config.exportRows ?? []);
        }
        return Promise.resolve(config.listRows ?? []);
      };

      const offsetFn = (n: number) => {
        spies.offsets.push(n);
        return resolveRows();
      };

      const limitFn = (n: number) => {
        spies.limits.push(n);
        if (isDetail || isAudit) {
          return resolveRows();
        }
        return {
          offset: offsetFn,
        };
      };

      const orderByFn = () => {
        spies.orderByCalls += 1;
        return {
          limit: limitFn,
        };
      };

      const whereFn = () => {
        if (isCount) {
          return resolveRows();
        }
        return {
          orderBy: orderByFn,
          limit: limitFn,
        };
      };

      return {
        from: () => ({
          where: whereFn,
        }),
      };
    },
    transaction:
      config.txImpl ??
      (async () => {
        throw new Error("Unexpected transaction call");
      }),
  };

  return { db, spies };
}

function makeStatusPatchRequest(
  id: string,
  body: unknown,
  options: { headers?: Record<string, string>; rawText?: string } = {},
) {
  return new Request(`${TEST_SITE_URL}/api/admin/registrations/${id}/status`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      origin: TEST_SITE_URL,
      host: "forum.example.ae",
      ...options.headers,
    },
    body: options.rawText ?? JSON.stringify(body),
  });
}

describe("admin registration management APIs (R10.4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("GET /api/admin/registrations (list)", () => {
    it("rejects unauthenticated requests with 401 and forbidden requests with 403", async () => {
      const unauthReq = new Request(`${TEST_SITE_URL}/api/admin/registrations`);
      const unauthRes = await handleAdminRegistrationsListGet(unauthReq, {
        requireAdminSession: makeAdminSessionFn(null),
      });
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.headers.get("cache-control")).toContain("no-store");

      const inactiveReq = new Request(`${TEST_SITE_URL}/api/admin/registrations`);
      const inactiveRes = await handleAdminRegistrationsListGet(inactiveReq, {
        requireAdminSession: makeAdminSessionFn({ ...reviewerAdmin, isActive: false }),
      });
      expect(inactiveRes.status).toBe(403);
    });

    it("enforces pagination limits and returns bounded sanitized list records", async () => {
      const { db, spies } = makeMockQueryDb({
        totalItems: 1,
        // Deliberately simulate extra sensitive properties on row to confirm DTO strips them
        listRows: [sampleFullRegistrationRow as unknown as SelectedListRegistrationRow],
      });

      const validReq = new Request(
        `${TEST_SITE_URL}/api/admin/registrations?page=2&pageSize=10&status=pending_review&search=Amina%25&sortBy=organization&sortOrder=asc`,
      );
      const res = await handleAdminRegistrationsListGet(validReq, {
        requireAdminSession: makeAdminSessionFn(reviewerAdmin),
        getDb: () => db,
      });

      expect(res.status).toBe(200);
      expect(spies.limits).toContain(10);
      expect(spies.offsets).toContain(10);
      expect(spies.orderByCalls).toBe(1);

      const json = (await res.json()) as {
        success: boolean;
        data: Array<Record<string, unknown>>;
        pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
        filters: Record<string, unknown>;
      };
      expect(json.success).toBe(true);
      expect(json.pagination).toEqual({
        page: 2,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
      });
      expect(json.filters).toEqual({
        status: "pending_review",
        search: "Amina%",
        sortBy: "organization",
        sortOrder: "asc",
      });

      const item = json.data[0];
      expect(item?.id).toBe(SAMPLE_REG_ID);
      expect(item?.fullName).toBe("Amina Al Mansoori");
      expect(item).not.toHaveProperty("ipHash");
      expect(item).not.toHaveProperty("userAgentSummary");
      expect(item).not.toHaveProperty("emailNormalized");
      expect(item).not.toHaveProperty("internalNotes");

      // Default pageSize check
      const defaultSpy = makeMockQueryDb({ totalItems: 0, listRows: [] });
      const defaultRes = await handleAdminRegistrationsListGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations`),
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => defaultSpy.db,
        },
      );
      expect(defaultRes.status).toBe(200);
      expect(defaultSpy.spies.limits).toContain(ADMIN_LIST_DEFAULT_PAGE_SIZE);
    });

    it("rejects invalid pagination, search length, status filter, and disallowed sort fields", async () => {
      const dbMock = makeMockQueryDb({});
      const badUrls = [
        `${TEST_SITE_URL}/api/admin/registrations?page=0`,
        `${TEST_SITE_URL}/api/admin/registrations?pageSize=101`,
        `${TEST_SITE_URL}/api/admin/registrations?pageSize=abc`,
        `${TEST_SITE_URL}/api/admin/registrations?status=hacked`,
        `${TEST_SITE_URL}/api/admin/registrations?sortBy=ipHash`,
        `${TEST_SITE_URL}/api/admin/registrations?sortOrder=random`,
        `${TEST_SITE_URL}/api/admin/registrations?search=${"a".repeat(121)}`,
      ];

      for (const url of badUrls) {
        const res = await handleAdminRegistrationsListGet(new Request(url), {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => dbMock.db,
        });
        expect(res.status).toBe(400);
      }

      // LIKE escaping helper check
      expect(escapeSqlLikePattern("100%_test\\org")).toBe("100\\%\\_test\\\\org");
    });

    it("returns safe 500 without leaking DB errors when list query fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { db } = makeMockQueryDb({
        throwOnSelect: new Error("sensitive pg error: table column details"),
      });

      const res = await handleAdminRegistrationsListGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations`),
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => db,
        },
      );

      expect(res.status).toBe(500);
      const json = (await res.json()) as { success: boolean; error: string };
      expect(json.success).toBe(false);
      expect(json.error).toBe("Unable to load registrations.");
      expect(JSON.stringify(json)).not.toContain("sensitive pg error");
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/admin/registrations/[id] (detail)", () => {
    it("rejects unauthorized access and malformed registration IDs", async () => {
      const unauthRes = await handleAdminRegistrationDetailGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/${SAMPLE_REG_ID}`),
        SAMPLE_REG_ID,
        { requireAdminSession: makeAdminSessionFn(null) },
      );
      expect(unauthRes.status).toBe(401);

      const { db } = makeMockQueryDb({});
      const badIdRes = await handleAdminRegistrationDetailGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/not-a-uuid`),
        "not-a-uuid",
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => db,
        },
      );
      expect(badIdRes.status).toBe(400);
    });

    it("returns 404 when registration does not exist", async () => {
      const { db } = makeMockQueryDb({ detailRows: [] });
      const res = await handleAdminRegistrationDetailGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/${SAMPLE_REG_ID}`),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => db,
        },
      );
      expect(res.status).toBe(404);
      const json = (await res.json()) as { success: boolean; error: string };
      expect(json.error).toBe("Registration not found.");
    });

    it("returns registration details, audit logs, and strips sensitive internal fields", async () => {
      const { db } = makeMockQueryDb({
        detailRows: [sampleFullRegistrationRow as unknown as SelectedDetailRegistrationRow],
        auditRows: [sampleAuditLogRow],
      });

      const res = await handleAdminRegistrationDetailGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/${SAMPLE_REG_ID}`),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => db,
        },
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");

      const json = (await res.json()) as {
        success: boolean;
        data: {
          registration: Record<string, unknown>;
          auditLogs: Array<Record<string, unknown>>;
        };
      };
      expect(json.success).toBe(true);
      expect(json.data.registration.id).toBe(SAMPLE_REG_ID);
      expect(json.data.registration.formattedPhone).toBe("+971 50 123 4567");
      expect(json.data.registration.allowedNextStatuses).toEqual(["approved", "declined"]);
      expect(json.data.registration.internalNotes).toBe("Initial screening note");
      expect(json.data.registration).not.toHaveProperty("ipHash");
      expect(json.data.registration).not.toHaveProperty("userAgentSummary");
      expect(json.data.registration).not.toHaveProperty("emailNormalized");

      expect(json.data.auditLogs).toHaveLength(1);
      expect(json.data.auditLogs[0]).toMatchObject({
        id: sampleAuditLogRow.id,
        actorType: "applicant",
        action: "registration_submitted",
        newStatus: "pending_review",
      });
    });
  });

  describe("PATCH /api/admin/registrations/[id]/status", () => {
    it("enforces authentication, same-origin CSRF checks, and strict request payloads", async () => {
      const unauthRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, { status: "approved" }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(null),
          getEnv: () => makeTestEnv(),
        },
      );
      expect(unauthRes.status).toBe(401);

      const csrfRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(
          SAMPLE_REG_ID,
          { status: "approved" },
          { headers: { origin: "https://evil.attacker.test" } },
        ),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getEnv: () => makeTestEnv(),
        },
      );
      expect(csrfRes.status).toBe(403);

      // Client-supplied reviewedByAdminId must be rejected by strict schema
      const spoofAdminRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, {
          status: "approved",
          reviewedByAdminId: superAdmin.id,
        }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getEnv: () => makeTestEnv(),
        },
      );
      expect(spoofAdminRes.status).toBe(400);

      // Invalid status value & oversized payload rejected
      const invalidStatusRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, { status: "pending_review" }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getEnv: () => makeTestEnv(),
        },
      );
      expect(invalidStatusRes.status).toBe(400);

      const oversizedRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, null, {
          rawText: JSON.stringify({
            status: "approved",
            internalNotes: "x".repeat(MAX_ADMIN_STATUS_BODY_BYTES + 100),
          }),
        }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getEnv: () => makeTestEnv(),
        },
      );
      expect(oversizedRes.status).toBe(400);
    });

    it("approves and declines using transitionRegistrationStatus, binding actorAdminId from session and writing atomic audit logs", async () => {
      const auditValuesSpy = vi.fn().mockResolvedValue(undefined);
      const outboxValuesSpy = vi.fn();
      const setCalls: Array<Record<string, unknown>> = [];

      const createTxDb = (currentRow: RegistrationRow): AdminRegistrationDbClient => ({
        select: () => ({}),
        transaction: async (fn) => {
          const tx = {
            select: () => ({
              from: () => ({
                where: () => ({
                  limit: async () => [currentRow],
                }),
              }),
            }),
            update: () => ({
              set: (values: Record<string, unknown>) => {
                setCalls.push(values);
                return {
                  where: () => ({
                    returning: async () => [
                      {
                        ...currentRow,
                        status: values.status as RegistrationRow["status"],
                        reviewedByAdminId: values.reviewedByAdminId as string,
                        reviewedAt: values.reviewedAt as Date,
                        updatedAt: values.updatedAt as Date,
                        ...(values.internalNotes !== undefined
                          ? { internalNotes: values.internalNotes as string }
                          : {}),
                      },
                    ],
                  }),
                };
              },
            }),
            insert: (table: unknown) => ({
              values: (values: Record<string, unknown>) => {
                if (table === emailOutbox) {
                  outboxValuesSpy(values);
                  return {
                    onConflictDoNothing: () => ({
                      returning: async () => [{ id: "outbox-approve-1" }],
                    }),
                  };
                }
                expect(table).toBe(registrationAuditLogs);
                auditValuesSpy(values);
                return {
                  returning: async () => [{ id: "audit-approve-1" }],
                };
              },
            }),
          };
          return fn(tx);
        },
      });

      const dispatchMock = vi.fn().mockRejectedValue(new Error("Resend timeout"));

      // Approve as reviewer: enqueues seat_confirmed, dispatches post-commit, still returns 200 on email outage
      const approveDb = createTxDb(sampleFullRegistrationRow);
      const approveRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, {
          status: "approved",
          internalNotes: "Verified board seat.",
        }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => approveDb,
          getEnv: () => makeTestEnv(),
          transitionStatus: transitionRegistrationStatus,
          dispatchOutboxJob: dispatchMock,
        },
      );

      expect(approveRes.status).toBe(200);
      const approveJson = (await approveRes.json()) as {
        success: boolean;
        data: { registration: Record<string, unknown> };
      };
      expect(approveJson.data.registration.status).toBe("approved");
      expect(approveJson.data.registration.reviewedByAdminId).toBe(reviewerAdmin.id);
      expect(approveJson.data.registration.allowedNextStatuses).toEqual(["declined"]);
      expect(approveJson.data.registration).not.toHaveProperty("ipHash");
      expect(approveJson.data.registration).not.toHaveProperty("userAgentSummary");

      expect(auditValuesSpy).toHaveBeenCalledWith({
        registrationId: SAMPLE_REG_ID,
        actorAdminId: reviewerAdmin.id,
        actorType: "admin",
        action: "status_changed",
        previousStatus: "pending_review",
        newStatus: "approved",
        metadata: { hasInternalNote: true },
      });
      expect(outboxValuesSpy).toHaveBeenCalledWith({
        registrationId: SAMPLE_REG_ID,
        auditLogId: "audit-approve-1",
        templateKey: "seat_confirmed",
        idempotencyKey: `seat_confirmed:${SAMPLE_REG_ID}:audit-approve-1`,
        status: "pending",
        attemptCount: 0,
        maxAttempts: 5,
      });
      expect(dispatchMock).toHaveBeenCalledTimes(1);
      expect(dispatchMock).toHaveBeenCalledWith(
        approveDb,
        "outbox-approve-1",
        expect.objectContaining({ timeoutMs: 4000 }),
      );

      // Decline approved record as super_admin: MUST NOT enqueue or dispatch any email
      outboxValuesSpy.mockClear();
      dispatchMock.mockClear();
      const approvedRow: RegistrationRow = {
        ...sampleFullRegistrationRow,
        status: "approved",
      };
      const declineDb = createTxDb(approvedRow);
      const declineRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, { status: "declined" }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(superAdmin),
          getDb: () => declineDb,
          getEnv: () => makeTestEnv(),
          transitionStatus: transitionRegistrationStatus,
          dispatchOutboxJob: dispatchMock,
        },
      );
      expect(declineRes.status).toBe(200);
      expect(outboxValuesSpy).not.toHaveBeenCalled();
      expect(dispatchMock).not.toHaveBeenCalled();
      const declineJson = (await declineRes.json()) as {
        data: { registration: Record<string, unknown> };
      };
      expect(declineJson.data.registration.status).toBe("declined");
      expect(declineJson.data.registration.reviewedByAdminId).toBe(superAdmin.id);
    });

    it("rejects invalid transitions (declined -> approved) and handles concurrent updates & DB failures", async () => {
      // Invalid transition via real lifecycle state machine
      const declinedDb: AdminRegistrationDbClient = {
        select: () => ({}),
        transaction: async (fn) =>
          fn({
            select: () => ({
              from: () => ({
                where: () => ({
                  limit: async () => [
                    { ...sampleFullRegistrationRow, status: "declined" as const },
                  ],
                }),
              }),
            }),
          }),
      };

      const invalidTransitionRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, { status: "approved" }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => declinedDb,
          getEnv: () => makeTestEnv(),
        },
      );
      expect(invalidTransitionRes.status).toBe(409);

      // Concurrent update conflict
      const concurrentDb: AdminRegistrationDbClient = {
        select: () => ({}),
        transaction: async (fn) =>
          fn({
            select: () => ({
              from: () => ({
                where: () => ({
                  limit: async () => [sampleFullRegistrationRow],
                }),
              }),
            }),
            update: () => ({
              set: () => ({
                where: () => ({
                  returning: async () => [],
                }),
              }),
            }),
          }),
      };

      const conflictRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, { status: "approved" }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => concurrentDb,
          getEnv: () => makeTestEnv(),
        },
      );
      expect(conflictRes.status).toBe(409);
      const conflictJson = (await conflictRes.json()) as { error: string };
      expect(conflictJson.error).toContain("concurrently");

      // DB error -> 500 without leaking raw message
      vi.spyOn(console, "error").mockImplementation(() => {});
      const failingDb: AdminRegistrationDbClient = {
        select: () => ({}),
        transaction: async () => {
          throw new Error("raw postgres connection error");
        },
      };
      const errorRes = await handleAdminRegistrationStatusPatch(
        makeStatusPatchRequest(SAMPLE_REG_ID, { status: "approved" }),
        SAMPLE_REG_ID,
        {
          requireAdminSession: makeAdminSessionFn(reviewerAdmin),
          getDb: () => failingDb,
          getEnv: () => makeTestEnv(),
        },
      );
      expect(errorRes.status).toBe(500);
      const errorJson = (await errorRes.json()) as { error: string };
      expect(errorJson.error).toBe("Unable to update registration status.");
      expect(JSON.stringify(errorJson)).not.toContain("raw postgres");
    });
  });

  describe("GET /api/admin/registrations/export (CSV export)", () => {
    it("forbids reviewers (403) and unauthenticated requests (401)", async () => {
      const authSpy = makeAdminSessionFn(reviewerAdmin);
      const reviewerRes = await handleAdminRegistrationsExportGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/export`),
        { requireAdminSession: authSpy },
      );

      expect(authSpy).toHaveBeenCalledWith({ allowedRoles: ["super_admin"] });
      expect(reviewerRes.status).toBe(403);

      const unauthRes = await handleAdminRegistrationsExportGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/export`),
        { requireAdminSession: makeAdminSessionFn(null) },
      );
      expect(unauthRes.status).toBe(401);
    });

    it("exports formula-safe, RFC-4180 escaped CSV with download headers and no sensitive internal fields for super_admin", async () => {
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
      const maliciousRow: SelectedExportRegistrationRow = {
        referenceCode: "CGF-26-TEST0001",
        status: "approved",
        firstName: '=cmd|" /C calc"!A0',
        lastName: "+SUM(A1:A2)",
        email: "delegate@fund.ae",
        phoneCountryCode: "+971",
        phone: "50 123 4567",
        organization: 'Sovereign "Capital", LLC',
        jobTitle: "@Managing Director",
        country: "United Arab Emirates",
        industry: "Sovereign Wealth & Institutional Investment",
        privacyConsent: true,
        privacyPolicyVersion: "v1.0",
        consentRecordedAt: new Date("2026-11-26T10:00:00Z"),
        reviewedAt: new Date("2026-11-26T12:00:00Z"),
        createdAt: new Date("2026-11-26T10:00:00Z"),
      };

      const { db, spies } = makeMockQueryDb({
        exportRows: [maliciousRow],
      });

      const res = await handleAdminRegistrationsExportGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/export?status=approved`),
        {
          requireAdminSession: makeAdminSessionFn(superAdmin),
          getDb: () => db,
          now: () => new Date("2026-11-27T14:00:00Z"),
        },
      );

      expect(res.status).toBe(200);
      expect(spies.limits).toContain(ADMIN_EXPORT_DEFAULT_PAGE_SIZE + 1);
      expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
      expect(res.headers.get("content-disposition")).toBe(
        'attachment; filename="cgf-registrations-export-2026-11-27.csv"',
      );
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("x-export-row-count")).toBe("1");
      expect(res.headers.get("x-export-has-more")).toBe("false");

      const csvText = await res.text();
      const lines = csvText.split("\r\n");
      expect(lines).toHaveLength(2);
      expect(lines[0]).not.toContain("ipHash");
      expect(lines[0]).not.toContain("userAgentSummary");
      expect(lines[0]).not.toContain("Internal Notes");
      expect(lines[1]).toContain(`"'=cmd|"" /C calc""!A0"`);
      expect(lines[1]).toContain(`"'+SUM(A1:A2)"`);
      expect(lines[1]).toContain(`"'@Managing Director"`);
      expect(lines[1]).toContain(`"Sovereign ""Capital"", LLC"`);

      // Verify structured audit log omits PII and logs adminUserId + rowCount
      expect(infoSpy).toHaveBeenCalledTimes(1);
      const logLine = String(infoSpy.mock.calls[0]?.[0]);
      expect(logLine).toContain(superAdmin.id);
      expect(logLine).not.toContain("delegate@fund.ae");
    });

    it("sets X-Export-Has-More when results exceed pageSize and returns safe 500 on DB failure", async () => {
      vi.spyOn(console, "info").mockImplementation(() => {});
      vi.spyOn(console, "error").mockImplementation(() => {});

      const rowTemplate: SelectedExportRegistrationRow = {
        referenceCode: "CGF-26-ROW00001",
        status: "pending_review",
        firstName: "Tariq",
        lastName: "Al Nahyan",
        email: "tariq@fund.ae",
        phoneCountryCode: null,
        phone: null,
        organization: "Gulf Holdings",
        jobTitle: "Director",
        country: "United Arab Emirates",
        industry: "Private Equity & Venture Capital",
        privacyConsent: true,
        privacyPolicyVersion: "v1.0",
        consentRecordedAt: new Date("2026-11-26T10:00:00Z"),
        reviewedAt: null,
        createdAt: new Date("2026-11-26T10:00:00Z"),
      };

      const { db: pagedDb } = makeMockQueryDb({
        exportRows: [rowTemplate, rowTemplate, rowTemplate],
      });
      const pagedRes = await handleAdminRegistrationsExportGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/export?page=1&pageSize=2`),
        {
          requireAdminSession: makeAdminSessionFn(superAdmin),
          getDb: () => pagedDb,
        },
      );
      expect(pagedRes.status).toBe(200);
      expect(pagedRes.headers.get("x-export-row-count")).toBe("2");
      expect(pagedRes.headers.get("x-export-has-more")).toBe("true");

      const { db: errorDb } = makeMockQueryDb({
        throwOnSelect: new Error("secret postgres failure"),
      });
      const errorRes = await handleAdminRegistrationsExportGet(
        new Request(`${TEST_SITE_URL}/api/admin/registrations/export`),
        {
          requireAdminSession: makeAdminSessionFn(superAdmin),
          getDb: () => errorDb,
        },
      );
      expect(errorRes.status).toBe(500);
      const errorJson = (await errorRes.json()) as { error: string };
      expect(errorJson.error).toBe("Unable to export registrations.");
      expect(JSON.stringify(errorJson)).not.toContain("secret postgres failure");
    });
  });
});
