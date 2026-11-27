import { and, eq } from "drizzle-orm";
import {
  registrationAuditLogs,
  registrations,
  type RegistrationRow,
} from "@/db/schema";
import { enqueueSeatConfirmedOutbox } from "@/lib/email/outbox";

export const REGISTRATION_STATUSES = ["pending_review", "approved", "declined"] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/**
 * Explicit curated-admission state transitions:
 * - pending_review -> approved | declined
 * - approved       -> declined (administrative revocation)
 * - declined       -> pending_review (re-opened for review; cannot bypass directly to approved)
 */
const ALLOWED_TRANSITIONS: Record<RegistrationStatus, readonly RegistrationStatus[]> = {
  pending_review: ["approved", "declined"],
  approved: ["declined"],
  declined: ["pending_review"],
};

export class InvalidStatusTransitionError extends Error {
  readonly fromStatus: RegistrationStatus;
  readonly toStatus: RegistrationStatus;

  constructor(fromStatus: RegistrationStatus, toStatus: RegistrationStatus) {
    super(`Transition from '${fromStatus}' to '${toStatus}' is not permitted.`);
    this.name = "InvalidStatusTransitionError";
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

export class RegistrationNotFoundError extends Error {
  constructor(registrationId: string) {
    super(`Registration '${registrationId}' was not found.`);
    this.name = "RegistrationNotFoundError";
  }
}

export class ConcurrentRegistrationUpdateError extends Error {
  constructor(registrationId: string) {
    super(`Registration '${registrationId}' status changed concurrently; please refresh and retry.`);
    this.name = "ConcurrentRegistrationUpdateError";
  }
}

export function isValidRegistrationStatus(value: string): value is RegistrationStatus {
  return (REGISTRATION_STATUSES as readonly string[]).includes(value);
}

export function getAllowedNextStatuses(current: RegistrationStatus): readonly RegistrationStatus[] {
  return ALLOWED_TRANSITIONS[current];
}

export function canTransitionStatus(
  fromStatus: RegistrationStatus,
  toStatus: RegistrationStatus,
): boolean {
  if (fromStatus === toStatus) {
    return false;
  }
  return ALLOWED_TRANSITIONS[fromStatus].includes(toStatus);
}

export function assertValidStatusTransition(
  fromStatus: RegistrationStatus,
  toStatus: RegistrationStatus,
): void {
  if (!canTransitionStatus(fromStatus, toStatus)) {
    throw new InvalidStatusTransitionError(fromStatus, toStatus);
  }
}

export interface TransitionRegistrationParams {
  registrationId: string;
  targetStatus: RegistrationStatus;
  actorAdminId: string;
  internalNotes?: string;
  onOutboxEnqueued?: (outboxId: string) => void;
}

export interface TransactionDbClient {
  transaction: <T>(
    fn: (tx: {
      select: (...args: unknown[]) => unknown;
      update: typeof Object;
      insert: typeof Object;
    }) => Promise<T>,
  ) => Promise<T>;
}

/**
 * Atomically transitions a registration's status inside a single PostgreSQL transaction:
 * 1. Fetches current status
 * 2. Validates transition against ALLOWED_TRANSITIONS
 * 3. Updates with optimistic WHERE (id = ? AND status = ?)
 * 4. Appends a PII-free audit log row
 */
export async function transitionRegistrationStatus(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: { transaction: (fn: (tx: any) => Promise<any>) => Promise<any> },
  params: TransitionRegistrationParams,
): Promise<RegistrationRow> {
  let enqueuedOutboxId: string | null = null;

  const updated = (await db.transaction(async (tx) => {
    const [existing] = (await tx
      .select()
      .from(registrations)
      .where(eq(registrations.id, params.registrationId))
      .limit(1)) as RegistrationRow[];

    if (!existing) {
      throw new RegistrationNotFoundError(params.registrationId);
    }

    assertValidStatusTransition(existing.status, params.targetStatus);

    const now = new Date();
    const [updatedRow] = (await tx
      .update(registrations)
      .set({
        status: params.targetStatus,
        reviewedByAdminId: params.actorAdminId,
        reviewedAt: now,
        updatedAt: now,
        ...(params.internalNotes !== undefined ? { internalNotes: params.internalNotes } : {}),
      })
      .where(
        and(
          eq(registrations.id, params.registrationId),
          eq(registrations.status, existing.status),
        ),
      )
      .returning()) as RegistrationRow[];

    if (!updatedRow) {
      throw new ConcurrentRegistrationUpdateError(params.registrationId);
    }

    const auditInsertChain = tx.insert(registrationAuditLogs).values({
      registrationId: updatedRow.id,
      actorAdminId: params.actorAdminId,
      actorType: "admin",
      action: "status_changed",
      previousStatus: existing.status,
      newStatus: params.targetStatus,
      metadata: {
        hasInternalNote: Boolean(params.internalNotes?.trim()),
      },
    });

    let auditLogId: string | null = null;
    if (
      auditInsertChain &&
      typeof (auditInsertChain as { returning?: unknown }).returning === "function"
    ) {
      const insertedAuditRows = (await (
        auditInsertChain as {
          returning: (cols: Record<string, unknown>) => Promise<Array<{ id: string }>>;
        }
      ).returning({ id: registrationAuditLogs.id })) as Array<{ id: string }>;
      auditLogId = insertedAuditRows[0]?.id ?? null;
    } else {
      await auditInsertChain;
    }

    if (params.targetStatus === "approved") {
      enqueuedOutboxId = await enqueueSeatConfirmedOutbox(tx, {
        registrationId: updatedRow.id,
        auditLogId,
      });
    }

    return updatedRow;
  })) as RegistrationRow;

  // Notify caller strictly AFTER transaction commit
  if (enqueuedOutboxId) {
    params.onOutboxEnqueued?.(enqueuedOutboxId);
  }

  return updated;
}
