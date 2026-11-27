-- Defense-in-depth privilege hardening and updated_at trigger enforcement.
-- Ensures public/Supabase client roles (PUBLIC, anon, authenticated) have zero
-- table privileges in addition to default-deny Row-Level Security.

REVOKE ALL ON TABLE "public"."admin_users" FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."registrations" FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."registration_audit_logs" FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."rate_limit_buckets" FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "public"."admin_users" FROM anon;
    REVOKE ALL ON TABLE "public"."registrations" FROM anon;
    REVOKE ALL ON TABLE "public"."registration_audit_logs" FROM anon;
    REVOKE ALL ON TABLE "public"."rate_limit_buckets" FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "public"."admin_users" FROM authenticated;
    REVOKE ALL ON TABLE "public"."registrations" FROM authenticated;
    REVOKE ALL ON TABLE "public"."registration_audit_logs" FROM authenticated;
    REVOKE ALL ON TABLE "public"."rate_limit_buckets" FROM authenticated;
  END IF;
END
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION "public"."cgf_set_updated_at"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "admin_users_set_updated_at"
BEFORE UPDATE ON "public"."admin_users"
FOR EACH ROW
EXECUTE FUNCTION "public"."cgf_set_updated_at"();--> statement-breakpoint

CREATE TRIGGER "registrations_set_updated_at"
BEFORE UPDATE ON "public"."registrations"
FOR EACH ROW
EXECUTE FUNCTION "public"."cgf_set_updated_at"();
