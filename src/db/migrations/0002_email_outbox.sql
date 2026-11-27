CREATE TYPE "public"."email_delivery_status" AS ENUM('pending', 'sending', 'sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration_id" uuid NOT NULL,
	"audit_log_id" uuid,
	"template_key" varchar(48) NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"status" "email_delivery_status" DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"provider_message_id" varchar(128),
	"last_error" varchar(255),
	"locked_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_outbox_template_key_nonempty_chk" CHECK (char_length(trim("email_outbox"."template_key")) > 0),
	CONSTRAINT "email_outbox_attempt_count_nonneg_chk" CHECK ("email_outbox"."attempt_count" >= 0),
	CONSTRAINT "email_outbox_max_attempts_pos_chk" CHECK ("email_outbox"."max_attempts" >= 1)
);
--> statement-breakpoint
ALTER TABLE "email_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_audit_log_id_registration_audit_logs_id_fk" FOREIGN KEY ("audit_log_id") REFERENCES "public"."registration_audit_logs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_outbox_idempotency_key_uq" ON "email_outbox" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "email_outbox_status_next_attempt_idx" ON "email_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "email_outbox_registration_id_idx" ON "email_outbox" USING btree ("registration_id");--> statement-breakpoint
REVOKE ALL ON TABLE "public"."email_outbox" FROM PUBLIC;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "public"."email_outbox" FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "public"."email_outbox" FROM authenticated;
  END IF;
END
$$;--> statement-breakpoint
CREATE TRIGGER "email_outbox_set_updated_at"
BEFORE UPDATE ON "public"."email_outbox"
FOR EACH ROW
EXECUTE FUNCTION "public"."cgf_set_updated_at"();