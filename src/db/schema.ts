import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const registrationStatusEnum = pgEnum("registration_status", [
  "pending_review",
  "approved",
  "declined",
]);

export const adminRoleEnum = pgEnum("admin_role", ["super_admin", "reviewer"]);

export const emailDeliveryStatusEnum = pgEnum("email_delivery_status", [
  "pending",
  "sending",
  "sent",
  "failed",
  "skipped",
]);

export const adminUsers = pgTable(
  "admin_users",
  {
    id: uuid("id").primaryKey(),
    email: varchar("email", { length: 254 }).notNull(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    role: adminRoleEnum("role").notNull().default("reviewer"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("admin_users_email_uq").on(table.email),
    check("admin_users_email_lowercase_chk", sql`${table.email} = lower(trim(${table.email}))`),
    check("admin_users_full_name_nonempty_chk", sql`char_length(trim(${table.fullName})) > 0`),
  ],
).enableRLS();

export const registrations = pgTable(
  "registrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceCode: varchar("reference_code", { length: 24 }).notNull(),
    firstName: varchar("first_name", { length: 80 }).notNull(),
    lastName: varchar("last_name", { length: 80 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    emailNormalized: varchar("email_normalized", { length: 254 }).notNull(),
    phoneCountryCode: varchar("phone_country_code", { length: 12 }),
    phone: varchar("phone", { length: 40 }),
    organization: varchar("organization", { length: 180 }).notNull(),
    jobTitle: varchar("job_title", { length: 160 }).notNull(),
    country: varchar("country", { length: 100 }).notNull(),
    industry: varchar("industry", { length: 80 }).notNull(),
    status: registrationStatusEnum("status").notNull().default("pending_review"),
    privacyConsent: boolean("privacy_consent").notNull(),
    privacyPolicyVersion: varchar("privacy_policy_version", { length: 32 }).notNull(),
    consentRecordedAt: timestamp("consent_recorded_at", { withTimezone: true }).notNull().defaultNow(),
    ipHash: varchar("ip_hash", { length: 64 }),
    userAgentSummary: varchar("user_agent_summary", { length: 255 }),
    internalNotes: text("internal_notes"),
    reviewedByAdminId: uuid("reviewed_by_admin_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("registrations_reference_code_uq").on(table.referenceCode),
    uniqueIndex("registrations_email_normalized_uq").on(table.emailNormalized),
    index("registrations_status_created_at_idx").on(table.status, table.createdAt),
    index("registrations_industry_idx").on(table.industry),
    check("registrations_privacy_consent_chk", sql`${table.privacyConsent} = true`),
    check(
      "registrations_email_normalized_chk",
      sql`${table.emailNormalized} = lower(trim(${table.email}))`,
    ),
    check(
      "registrations_reference_code_nonempty_chk",
      sql`char_length(trim(${table.referenceCode})) > 0`,
    ),
    check("registrations_first_name_nonempty_chk", sql`char_length(trim(${table.firstName})) > 0`),
    check("registrations_last_name_nonempty_chk", sql`char_length(trim(${table.lastName})) > 0`),
    check(
      "registrations_organization_nonempty_chk",
      sql`char_length(trim(${table.organization})) > 0`,
    ),
    check("registrations_job_title_nonempty_chk", sql`char_length(trim(${table.jobTitle})) > 0`),
    check("registrations_country_nonempty_chk", sql`char_length(trim(${table.country})) > 0`),
    check("registrations_industry_nonempty_chk", sql`char_length(trim(${table.industry})) > 0`),
  ],
).enableRLS();

export const registrationAuditLogs = pgTable(
  "registration_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    actorAdminId: uuid("actor_admin_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    actorType: varchar("actor_type", { length: 24 }).notNull(),
    action: varchar("action", { length: 64 }).notNull(),
    previousStatus: registrationStatusEnum("previous_status"),
    newStatus: registrationStatusEnum("new_status"),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_registration_created_idx").on(table.registrationId, table.createdAt),
    index("audit_logs_actor_created_idx").on(table.actorAdminId, table.createdAt),
    check(
      "audit_logs_actor_type_chk",
      sql`${table.actorType} IN ('applicant', 'admin', 'system')`,
    ),
  ],
).enableRLS();

export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    keyHash: varchar("key_hash", { length: 128 }).primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    requestCount: integer("request_count").notNull().default(1),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("rate_limit_buckets_expires_at_idx").on(table.expiresAt),
    check("rate_limit_buckets_count_positive_chk", sql`${table.requestCount} >= 1`),
  ],
).enableRLS();

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    auditLogId: uuid("audit_log_id").references(() => registrationAuditLogs.id, {
      onDelete: "set null",
    }),
    templateKey: varchar("template_key", { length: 48 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    status: emailDeliveryStatusEnum("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    providerMessageId: varchar("provider_message_id", { length: 128 }),
    lastError: varchar("last_error", { length: 255 }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_outbox_idempotency_key_uq").on(table.idempotencyKey),
    index("email_outbox_status_next_attempt_idx").on(table.status, table.nextAttemptAt),
    index("email_outbox_registration_id_idx").on(table.registrationId),
    check(
      "email_outbox_template_key_nonempty_chk",
      sql`char_length(trim(${table.templateKey})) > 0`,
    ),
    check("email_outbox_attempt_count_nonneg_chk", sql`${table.attemptCount} >= 0`),
    check("email_outbox_max_attempts_pos_chk", sql`${table.maxAttempts} >= 1`),
  ],
).enableRLS();

export type AdminUserRow = typeof adminUsers.$inferSelect;
export type NewAdminUserRow = typeof adminUsers.$inferInsert;
export type RegistrationRow = typeof registrations.$inferSelect;
export type NewRegistrationRow = typeof registrations.$inferInsert;
export type RegistrationAuditLogRow = typeof registrationAuditLogs.$inferSelect;
export type NewRegistrationAuditLogRow = typeof registrationAuditLogs.$inferInsert;
export type RateLimitBucketRow = typeof rateLimitBuckets.$inferSelect;
export type EmailDeliveryStatus = (typeof emailDeliveryStatusEnum.enumValues)[number];
export type EmailOutboxRow = typeof emailOutbox.$inferSelect;
export type NewEmailOutboxRow = typeof emailOutbox.$inferInsert;
