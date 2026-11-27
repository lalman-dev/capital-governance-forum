import fs from "node:fs";
import path from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  adminUsers,
  emailDeliveryStatusEnum,
  emailOutbox,
  rateLimitBuckets,
  registrationAuditLogs,
  registrations,
} from "@/db/schema";

describe("Drizzle schema and greenfield SQL migrations", () => {
  it("enables RLS, removes redundant full_name, and enforces consistency checks", () => {
    const tables = [
      adminUsers,
      registrations,
      registrationAuditLogs,
      rateLimitBuckets,
      emailOutbox,
    ];

    for (const table of tables) {
      const cfg = getTableConfig(table);
      expect(cfg.enableRLS).toBe(true);
    }

    const regCfg = getTableConfig(registrations);
    const columnNames = regCfg.columns.map((c) => c.name);
    expect(regCfg.name).toBe("registrations");
    expect(columnNames).not.toContain("full_name");
    expect(columnNames).toEqual(
      expect.arrayContaining([
        "first_name",
        "last_name",
        "email",
        "email_normalized",
        "phone_country_code",
        "phone",
        "organization",
        "job_title",
        "country",
        "industry",
      ]),
    );

    expect(regCfg.indexes.map((i) => i.config.name)).toEqual(
      expect.arrayContaining([
        "registrations_reference_code_uq",
        "registrations_email_normalized_uq",
        "registrations_status_created_at_idx",
        "registrations_industry_idx",
      ]),
    );
    expect(regCfg.checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        "registrations_privacy_consent_chk",
        "registrations_email_normalized_chk",
        "registrations_reference_code_nonempty_chk",
        "registrations_first_name_nonempty_chk",
        "registrations_last_name_nonempty_chk",
        "registrations_organization_nonempty_chk",
        "registrations_job_title_nonempty_chk",
        "registrations_country_nonempty_chk",
        "registrations_industry_nonempty_chk",
      ]),
    );
  });

  it("maintains a clean greenfield baseline migration and privilege hardening script", () => {
    const migrationsDir = path.resolve(process.cwd(), "src/db/migrations");
    const journalPath = path.join(migrationsDir, "meta/_journal.json");

    expect(fs.existsSync(journalPath)).toBe(true);
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
      entries: Array<{ tag: string }>;
    };
    expect(journal.entries.map((e) => e.tag)).toEqual([
      "0000_initial_baseline",
      "0001_privilege_hardening",
      "0002_email_outbox",
    ]);

    const baselineSql = fs.readFileSync(
      path.join(migrationsDir, "0000_initial_baseline.sql"),
      "utf8",
    );
    expect(baselineSql).not.toContain("DROP COLUMN");
    expect(baselineSql).not.toContain('"full_name" varchar(160) NOT NULL,\n\t"email"');
    expect(baselineSql).toContain('ALTER TABLE "registrations" ENABLE ROW LEVEL SECURITY');
    expect(baselineSql).toContain('ALTER TABLE "registration_audit_logs" ENABLE ROW LEVEL SECURITY');
    expect(baselineSql).toContain('ALTER TABLE "admin_users" ENABLE ROW LEVEL SECURITY');
    expect(baselineSql).toContain('ALTER TABLE "rate_limit_buckets" ENABLE ROW LEVEL SECURITY');
    expect(baselineSql).toContain('CREATE UNIQUE INDEX "registrations_email_normalized_uq"');
    expect(baselineSql).toContain('CREATE UNIQUE INDEX "registrations_reference_code_uq"');

    const hardeningSql = fs.readFileSync(
      path.join(migrationsDir, "0001_privilege_hardening.sql"),
      "utf8",
    );
    expect(hardeningSql).toContain('REVOKE ALL ON TABLE "public"."registrations" FROM PUBLIC');
    expect(hardeningSql).toContain('REVOKE ALL ON TABLE "public"."registrations" FROM anon');
    expect(hardeningSql).toContain(
      'REVOKE ALL ON TABLE "public"."registrations" FROM authenticated',
    );
    expect(hardeningSql).toContain('REVOKE ALL ON TABLE "public"."admin_users" FROM anon');
    expect(hardeningSql).toContain(
      'REVOKE ALL ON TABLE "public"."registration_audit_logs" FROM authenticated',
    );
    expect(hardeningSql).toContain("cgf_set_updated_at");
  });

  it("defines email_delivery_status enum, email_outbox table, foreign keys, RLS, and non-destructive migration 0002", () => {
    expect(emailDeliveryStatusEnum.enumValues).toEqual([
      "pending",
      "sending",
      "sent",
      "failed",
      "skipped",
    ]);

    const outboxCfg = getTableConfig(emailOutbox);
    expect(outboxCfg.name).toBe("email_outbox");
    expect(outboxCfg.enableRLS).toBe(true);

    const columnByName = new Map(outboxCfg.columns.map((c) => [c.name, c]));
    expect(Array.from(columnByName.keys())).toEqual([
      "id",
      "registration_id",
      "audit_log_id",
      "template_key",
      "idempotency_key",
      "status",
      "attempt_count",
      "max_attempts",
      "provider_message_id",
      "last_error",
      "locked_at",
      "next_attempt_at",
      "sent_at",
      "created_at",
      "updated_at",
    ]);

    // Ensure no unnecessary delegate PII is duplicated in email_outbox
    for (const forbiddenColumn of [
      "email",
      "first_name",
      "last_name",
      "full_name",
      "phone",
      "organization",
    ]) {
      expect(columnByName.has(forbiddenColumn)).toBe(false);
    }

    expect(columnByName.get("id")?.hasDefault).toBe(true);
    expect(columnByName.get("registration_id")?.notNull).toBe(true);
    expect(columnByName.get("audit_log_id")?.notNull).toBe(false);
    expect(columnByName.get("template_key")?.notNull).toBe(true);
    expect(columnByName.get("idempotency_key")?.notNull).toBe(true);
    expect(columnByName.get("status")?.default).toBe("pending");
    expect(columnByName.get("attempt_count")?.default).toBe(0);
    expect(columnByName.get("max_attempts")?.default).toBe(5);
    expect(columnByName.get("provider_message_id")?.notNull).toBe(false);
    expect(columnByName.get("last_error")?.notNull).toBe(false);
    expect(columnByName.get("locked_at")?.notNull).toBe(false);
    expect(columnByName.get("next_attempt_at")?.hasDefault).toBe(true);
    expect(columnByName.get("sent_at")?.notNull).toBe(false);
    expect(columnByName.get("created_at")?.hasDefault).toBe(true);
    expect(columnByName.get("updated_at")?.hasDefault).toBe(true);

    const idempotencyIdx = outboxCfg.indexes.find(
      (idx) => idx.config.name === "email_outbox_idempotency_key_uq",
    );
    expect(idempotencyIdx?.config.unique).toBe(true);
    expect(outboxCfg.indexes.map((idx) => idx.config.name)).toEqual(
      expect.arrayContaining([
        "email_outbox_idempotency_key_uq",
        "email_outbox_status_next_attempt_idx",
        "email_outbox_registration_id_idx",
      ]),
    );

    const fkSummaries = outboxCfg.foreignKeys.map((fk) => ({
      columns: fk.reference().columns.map((c) => c.name),
      foreignTable: getTableConfig(fk.reference().foreignTable).name,
      foreignColumns: fk.reference().foreignColumns.map((c) => c.name),
      onDelete: fk.onDelete,
    }));
    expect(fkSummaries).toEqual(
      expect.arrayContaining([
        {
          columns: ["registration_id"],
          foreignTable: "registrations",
          foreignColumns: ["id"],
          onDelete: "cascade",
        },
        {
          columns: ["audit_log_id"],
          foreignTable: "registration_audit_logs",
          foreignColumns: ["id"],
          onDelete: "set null",
        },
      ]),
    );

    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), "src/db/migrations/0002_email_outbox.sql"),
      "utf8",
    );
    expect(migrationSql).toContain(
      `CREATE TYPE "public"."email_delivery_status" AS ENUM('pending', 'sending', 'sent', 'failed', 'skipped')`,
    );
    expect(migrationSql).toContain('CREATE TABLE "email_outbox"');
    expect(migrationSql).toContain('ALTER TABLE "email_outbox" ENABLE ROW LEVEL SECURITY');
    expect(migrationSql).not.toMatch(/CREATE\s+POLICY/i);
    expect(migrationSql).toContain('REVOKE ALL ON TABLE "public"."email_outbox" FROM PUBLIC');
    expect(migrationSql).toContain('REVOKE ALL ON TABLE "public"."email_outbox" FROM anon');
    expect(migrationSql).toContain(
      'REVOKE ALL ON TABLE "public"."email_outbox" FROM authenticated',
    );
    expect(migrationSql).toContain('CREATE TRIGGER "email_outbox_set_updated_at"');
    expect(migrationSql).toContain('"public"."cgf_set_updated_at"()');
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "email_outbox_idempotency_key_uq"');
    expect(migrationSql).toContain('CREATE INDEX "email_outbox_status_next_attempt_idx"');

    // Non-destructive verification against existing tables
    expect(migrationSql).not.toMatch(/DROP\s+TABLE/i);
    expect(migrationSql).not.toMatch(/DROP\s+COLUMN/i);
    expect(migrationSql).not.toMatch(/TRUNCATE/i);
    expect(migrationSql).not.toMatch(
      /ALTER\s+TABLE\s+"?(?:public"\."?)?(?:registrations|admin_users|registration_audit_logs|rate_limit_buckets)/i,
    );
  });
});
