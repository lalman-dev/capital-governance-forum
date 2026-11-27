import { describe, expect, it, vi } from "vitest";
import { emailOutbox, registrationAuditLogs, type RegistrationRow } from "@/db/schema";
import {
  assertValidStatusTransition,
  canTransitionStatus,
  ConcurrentRegistrationUpdateError,
  getAllowedNextStatuses,
  InvalidStatusTransitionError,
  RegistrationNotFoundError,
  transitionRegistrationStatus,
} from "@/lib/registration/lifecycle";
import {
  formatDelegateFullName,
  formatDelegatePhone,
  normalizeEmail,
  registrationStatusLookupSchema,
  registrationSubmissionSchema,
} from "@/lib/registration/validation";

const baseRow: RegistrationRow = {
  id: "11111111-1111-4111-8111-111111111111",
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
  ipHash: "abc123",
  userAgentSummary: "Mozilla/5.0",
  internalNotes: null,
  reviewedByAdminId: null,
  reviewedAt: null,
  createdAt: new Date("2026-11-26T10:00:00Z"),
  updatedAt: new Date("2026-11-26T10:00:00Z"),
};

describe("registration lifecycle state machine", () => {
  it("enforces valid transitions and rejects arbitrary jumps or no-ops", () => {
    expect(canTransitionStatus("pending_review", "approved")).toBe(true);
    expect(canTransitionStatus("pending_review", "declined")).toBe(true);
    expect(canTransitionStatus("approved", "declined")).toBe(true);
    expect(canTransitionStatus("declined", "pending_review")).toBe(true);

    expect(canTransitionStatus("pending_review", "pending_review")).toBe(false);
    expect(canTransitionStatus("approved", "approved")).toBe(false);
    expect(canTransitionStatus("approved", "pending_review")).toBe(false);
    expect(canTransitionStatus("declined", "approved")).toBe(false);

    expect(getAllowedNextStatuses("pending_review")).toEqual(["approved", "declined"]);
    expect(() => assertValidStatusTransition("declined", "approved")).toThrow(
      InvalidStatusTransitionError,
    );
  });

  it("updates status and inserts PII-free audit log atomically inside a transaction", async () => {
    const updatedRow: RegistrationRow = {
      ...baseRow,
      status: "approved",
      internalNotes: "Verified institutional delegate",
      reviewedByAdminId: "22222222-2222-4222-8222-222222222222",
    };

    const auditInsertValues = vi.fn().mockResolvedValue(undefined);
    const outboxInsertValues = vi.fn().mockImplementation(() => ({
      onConflictDoNothing: () => ({
        returning: async () => [{ id: "outbox-confirm-1" }],
      }),
    }));
    const onOutboxEnqueued = vi.fn();
    let txCommitted = false;

    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [baseRow],
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [updatedRow],
          }),
        }),
      }),
      insert: (table: unknown) => ({
        values: (values: Record<string, unknown>) => {
          if (table === emailOutbox) {
            expect(txCommitted).toBe(false);
            return outboxInsertValues(values);
          }
          expect(table).toBe(registrationAuditLogs);
          return auditInsertValues(values);
        },
      }),
    };

    const fakeDb = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      transaction: async (fn: (tx: any) => Promise<RegistrationRow>) => {
        const res = await fn(mockTx);
        txCommitted = true;
        return res;
      },
    };

    const result = await transitionRegistrationStatus(fakeDb, {
      registrationId: baseRow.id,
      targetStatus: "approved",
      actorAdminId: "22222222-2222-4222-8222-222222222222",
      internalNotes: "Verified institutional delegate",
      onOutboxEnqueued: (id) => {
        expect(txCommitted).toBe(true);
        onOutboxEnqueued(id);
      },
    });

    expect(result.status).toBe("approved");
    expect(auditInsertValues).toHaveBeenCalledWith({
      registrationId: baseRow.id,
      actorAdminId: "22222222-2222-4222-8222-222222222222",
      actorType: "admin",
      action: "status_changed",
      previousStatus: "pending_review",
      newStatus: "approved",
      metadata: { hasInternalNote: true },
    });
    expect(outboxInsertValues).toHaveBeenCalledWith({
      registrationId: baseRow.id,
      auditLogId: null,
      templateKey: "seat_confirmed",
      idempotencyKey: `seat_confirmed:${baseRow.id}`,
      status: "pending",
      attemptCount: 0,
      maxAttempts: 5,
    });
    expect(onOutboxEnqueued).toHaveBeenCalledWith("outbox-confirm-1");
  });

  it("does NOT enqueue any email outbox job when transitioning to declined or on failure", async () => {
    const declinedRow: RegistrationRow = {
      ...baseRow,
      status: "declined",
    };
    const outboxInsertSpy = vi.fn();
    const onOutboxEnqueued = vi.fn();

    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [baseRow],
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [declinedRow],
          }),
        }),
      }),
      insert: (table: unknown) => ({
        values: async (values: Record<string, unknown>) => {
          if (table === emailOutbox) {
            outboxInsertSpy(values);
          }
        },
      }),
    };

    const result = await transitionRegistrationStatus(
      { transaction: async (fn) => fn(mockTx) },
      {
        registrationId: baseRow.id,
        targetStatus: "declined",
        actorAdminId: "22222222-2222-4222-8222-222222222222",
        onOutboxEnqueued,
      },
    );

    expect(result.status).toBe("declined");
    expect(outboxInsertSpy).not.toHaveBeenCalled();
    expect(onOutboxEnqueued).not.toHaveBeenCalled();
  });

  it("throws RegistrationNotFoundError if record does not exist", async () => {
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
    };

    const fakeDb = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      transaction: async (fn: (tx: any) => Promise<RegistrationRow>) => fn(mockTx),
    };

    await expect(
      transitionRegistrationStatus(fakeDb, {
        registrationId: "missing-id",
        targetStatus: "approved",
        actorAdminId: "admin-id",
      }),
    ).rejects.toThrow(RegistrationNotFoundError);
  });

  it("throws ConcurrentRegistrationUpdateError if row changes between read and update", async () => {
    const mockTx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [baseRow],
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
    };

    const fakeDb = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      transaction: async (fn: (tx: any) => Promise<RegistrationRow>) => fn(mockTx),
    };

    await expect(
      transitionRegistrationStatus(fakeDb, {
        registrationId: baseRow.id,
        targetStatus: "approved",
        actorAdminId: "admin-id",
      }),
    ).rejects.toThrow(ConcurrentRegistrationUpdateError);
  });
});

describe("registration input validation", () => {
  it("validates a complete submission matching reference fields and enforces consent", () => {
    const parsed = registrationSubmissionSchema.parse({
      firstName: "  Tariq\u0007 ",
      lastName: " Al Nahyan ",
      email: "  Tariq@Fund.ae ",
      jobTitle: "Managing Director",
      organization: "Abu Dhabi Energy Group",
      phoneCountryCode: "+971",
      phone: "50 123 4567",
      country: "United Arab Emirates",
      industry: "Energy & Utilities",
      privacyConsent: true,
    });

    expect(parsed.firstName).toBe("Tariq");
    expect(parsed.lastName).toBe("Al Nahyan");
    expect(normalizeEmail(parsed.email)).toBe("tariq@fund.ae");

    expect(() =>
      registrationSubmissionSchema.parse({
        firstName: "Tariq",
        lastName: "Al Nahyan",
        email: "tariq@fund.ae",
        jobTitle: "MD",
        organization: "Fund",
        country: "United Arab Emirates",
        industry: "Energy & Utilities",
        privacyConsent: false,
      }),
    ).toThrow();
  });

  it("normalizes and validates status lookup inputs", () => {
    const lookup = registrationStatusLookupSchema.parse({
      referenceCode: " cgf-26-8k4p9w2m ",
      email: "  USER@Example.AE ",
    });

    expect(lookup).toEqual({
      referenceCode: "CGF-26-8K4P9W2M",
      email: "user@example.ae",
    });

    expect(() =>
      registrationStatusLookupSchema.parse({
        referenceCode: "BAD-CODE",
        email: "user@example.ae",
      }),
    ).toThrow();
  });

  it("derives full display name and formatted phone from split fields", () => {
    expect(formatDelegateFullName("  Amina ", " Al Mansoori  ")).toBe("Amina Al Mansoori");
    expect(formatDelegatePhone("+971", " 50 123 4567 ")).toBe("+971 50 123 4567");
    expect(formatDelegatePhone("+971", "")).toBe("");
    expect(formatDelegatePhone(null, "50 123 4567")).toBe("50 123 4567");
  });
});
