import { eventContent } from "@/content/event";
import {
  registrationAuditLogs,
  registrations,
  type RegistrationRow,
} from "@/db/schema";
import { enqueueRegistrationReceivedOutbox } from "@/lib/email/outbox";
import type { NormalizedRegistrationInput } from "@/lib/registration/validation";
import { generateReferenceCode } from "@/lib/security/reference-id";

const MAX_REFERENCE_GENERATION_ATTEMPTS = 3;

export const EMAIL_UNIQUE_CONSTRAINT = "registrations_email_normalized_uq";
export const REFERENCE_CODE_UNIQUE_CONSTRAINT = "registrations_reference_code_uq";

export class DuplicateRegistrationError extends Error {
  constructor() {
    super("A registration with this email address already exists.");
    this.name = "DuplicateRegistrationError";
  }
}

export class ReferenceCodeGenerationError extends Error {
  constructor() {
    super("Failed to allocate a unique registration reference code after bounded retries.");
    this.name = "ReferenceCodeGenerationError";
  }
}

export interface PgUniqueViolation {
  code: string;
  constraintName: string | null;
}

/**
 * Unwraps DrizzleQueryError / postgres.js PostgresError chains (up to depth 4)
 * to extract PostgreSQL SQLSTATE error code and constraint name safely.
 */
export function extractPgUniqueViolation(error: unknown): PgUniqueViolation | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const candidate = current as {
      code?: unknown;
      constraint_name?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (candidate.code === "23505") {
      const rawConstraint = candidate.constraint_name ?? candidate.constraint;
      return {
        code: "23505",
        constraintName: typeof rawConstraint === "string" ? rawConstraint : null,
      };
    }
    current = candidate.cause;
  }
  return null;
}

export interface CreateRegistrationParams {
  input: NormalizedRegistrationInput;
  ipHash: string | null;
  userAgentSummary: string | null;
}

export interface CreateRegistrationResult {
  id: string;
  referenceCode: string;
  status: RegistrationRow["status"];
  outboxId?: string | null;
}

export interface RegistrationPersistenceDb {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  transaction: <T>(fn: (tx: any) => Promise<T>) => Promise<T>;
}

export interface CreateRegistrationDeps {
  generateReference?: () => string;
  privacyPolicyVersion?: string;
}

/**
 * Inserts a new applicant registration in `pending_review` state and records
 * a PII-free `registration_audit_logs` entry inside a single ACID transaction.
 *
 * Relies on the database unique index (`registrations_email_normalized_uq`) as the
 * single source of truth for duplicate detection, and performs bounded retries only
 * if a generated `reference_code` collides (`registrations_reference_code_uq`).
 */
export async function createRegistration(
  db: RegistrationPersistenceDb,
  params: CreateRegistrationParams,
  deps: CreateRegistrationDeps = {},
): Promise<CreateRegistrationResult> {
  const genRef = deps.generateReference ?? generateReferenceCode;
  const policyVersion = deps.privacyPolicyVersion ?? eventContent.privacyPolicyVersion;

  for (let attempt = 1; attempt <= MAX_REFERENCE_GENERATION_ATTEMPTS; attempt += 1) {
    const referenceCode = genRef();

    try {
      const inserted = await db.transaction(async (tx) => {
        const [row] = (await tx
          .insert(registrations)
          .values({
            referenceCode,
            firstName: params.input.firstName,
            lastName: params.input.lastName,
            email: params.input.email,
            emailNormalized: params.input.emailNormalized,
            phoneCountryCode: params.input.phoneCountryCode,
            phone: params.input.phone,
            organization: params.input.organization,
            jobTitle: params.input.jobTitle,
            country: params.input.country,
            industry: params.input.industry,
            status: "pending_review",
            privacyConsent: params.input.privacyConsent,
            privacyPolicyVersion: policyVersion,
            ipHash: params.ipHash,
            userAgentSummary: params.userAgentSummary,
          })
          .returning({
            id: registrations.id,
            referenceCode: registrations.referenceCode,
            status: registrations.status,
          })) as CreateRegistrationResult[];

        if (!row) {
          throw new Error("Registration insert returned no record.");
        }

        const auditInsertChain = tx.insert(registrationAuditLogs).values({
          registrationId: row.id,
          actorAdminId: null,
          actorType: "applicant",
          action: "registration_submitted",
          previousStatus: null,
          newStatus: "pending_review",
          metadata: {
            source: "public_api",
            country: params.input.country,
            industry: params.input.industry,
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

        const outboxId = await enqueueRegistrationReceivedOutbox(tx, {
          registrationId: row.id,
          auditLogId,
        });

        return {
          ...row,
          outboxId,
        };
      });

      return inserted;
    } catch (error) {
      const uniqueViolation = extractPgUniqueViolation(error);
      if (uniqueViolation?.constraintName === EMAIL_UNIQUE_CONSTRAINT) {
        throw new DuplicateRegistrationError();
      }
      if (uniqueViolation?.constraintName === REFERENCE_CODE_UNIQUE_CONSTRAINT) {
        if (attempt < MAX_REFERENCE_GENERATION_ATTEMPTS) {
          continue;
        }
        throw new ReferenceCodeGenerationError();
      }
      throw error;
    }
  }

  throw new ReferenceCodeGenerationError();
}
