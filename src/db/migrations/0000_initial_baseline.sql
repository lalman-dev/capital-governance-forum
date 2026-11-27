CREATE TYPE "public"."admin_role" AS ENUM('super_admin', 'reviewer');--> statement-breakpoint
CREATE TYPE "public"."registration_status" AS ENUM('pending_review', 'approved', 'declined');--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" varchar(254) NOT NULL,
	"full_name" varchar(160) NOT NULL,
	"role" "admin_role" DEFAULT 'reviewer' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_users_email_lowercase_chk" CHECK ("admin_users"."email" = lower(trim("admin_users"."email"))),
	CONSTRAINT "admin_users_full_name_nonempty_chk" CHECK (char_length(trim("admin_users"."full_name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "admin_users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_limit_buckets" (
	"key_hash" varchar(128) PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"request_count" integer DEFAULT 1 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rate_limit_buckets_count_positive_chk" CHECK ("rate_limit_buckets"."request_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "rate_limit_buckets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "registration_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration_id" uuid NOT NULL,
	"actor_admin_id" uuid,
	"actor_type" varchar(24) NOT NULL,
	"action" varchar(64) NOT NULL,
	"previous_status" "registration_status",
	"new_status" "registration_status",
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_logs_actor_type_chk" CHECK ("registration_audit_logs"."actor_type" IN ('applicant', 'admin', 'system'))
);
--> statement-breakpoint
ALTER TABLE "registration_audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference_code" varchar(24) NOT NULL,
	"first_name" varchar(80) NOT NULL,
	"last_name" varchar(80) NOT NULL,
	"email" varchar(254) NOT NULL,
	"email_normalized" varchar(254) NOT NULL,
	"phone_country_code" varchar(12),
	"phone" varchar(40),
	"organization" varchar(180) NOT NULL,
	"job_title" varchar(160) NOT NULL,
	"country" varchar(100) NOT NULL,
	"industry" varchar(80) NOT NULL,
	"status" "registration_status" DEFAULT 'pending_review' NOT NULL,
	"privacy_consent" boolean NOT NULL,
	"privacy_policy_version" varchar(32) NOT NULL,
	"consent_recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" varchar(64),
	"user_agent_summary" varchar(255),
	"internal_notes" text,
	"reviewed_by_admin_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registrations_privacy_consent_chk" CHECK ("registrations"."privacy_consent" = true),
	CONSTRAINT "registrations_email_normalized_chk" CHECK ("registrations"."email_normalized" = lower(trim("registrations"."email"))),
	CONSTRAINT "registrations_reference_code_nonempty_chk" CHECK (char_length(trim("registrations"."reference_code")) > 0),
	CONSTRAINT "registrations_first_name_nonempty_chk" CHECK (char_length(trim("registrations"."first_name")) > 0),
	CONSTRAINT "registrations_last_name_nonempty_chk" CHECK (char_length(trim("registrations"."last_name")) > 0),
	CONSTRAINT "registrations_organization_nonempty_chk" CHECK (char_length(trim("registrations"."organization")) > 0),
	CONSTRAINT "registrations_job_title_nonempty_chk" CHECK (char_length(trim("registrations"."job_title")) > 0),
	CONSTRAINT "registrations_country_nonempty_chk" CHECK (char_length(trim("registrations"."country")) > 0),
	CONSTRAINT "registrations_industry_nonempty_chk" CHECK (char_length(trim("registrations"."industry")) > 0)
);
--> statement-breakpoint
ALTER TABLE "registrations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "registration_audit_logs" ADD CONSTRAINT "registration_audit_logs_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_audit_logs" ADD CONSTRAINT "registration_audit_logs_actor_admin_id_admin_users_id_fk" FOREIGN KEY ("actor_admin_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_reviewed_by_admin_id_admin_users_id_fk" FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_email_uq" ON "admin_users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "rate_limit_buckets_expires_at_idx" ON "rate_limit_buckets" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "audit_logs_registration_created_idx" ON "registration_audit_logs" USING btree ("registration_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "registration_audit_logs" USING btree ("actor_admin_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "registrations_reference_code_uq" ON "registrations" USING btree ("reference_code");--> statement-breakpoint
CREATE UNIQUE INDEX "registrations_email_normalized_uq" ON "registrations" USING btree ("email_normalized");--> statement-breakpoint
CREATE INDEX "registrations_status_created_at_idx" ON "registrations" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "registrations_industry_idx" ON "registrations" USING btree ("industry");