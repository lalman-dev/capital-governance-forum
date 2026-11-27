# Operator Runbook — Initial Administrator Bootstrap

Provisioning the first `super_admin` is an **operator-only** out-of-band procedure. Do **not** embed passwords, seed scripts with credentials, or `SUPABASE_SERVICE_ROLE_KEY` inside application source code or client bundles.

## Prerequisites

1. `0000_initial_baseline.sql` and `0001_privilege_hardening.sql` are applied to Supabase PostgreSQL.
2. Public self-signup is disabled in **Supabase Dashboard → Authentication → Providers / Sign Up** (invite-only / admin-created users only).

## Step 1 — Create Auth User in Supabase Dashboard

1. Open **Supabase Dashboard → Authentication → Users**.
2. Click **Add user → Send invitation** (recommended) or **Create new user** with a unique, operator-chosen password (never a default or shared password).
3. Copy the newly created user's **User UID** (`uuid`) and lowercase email address.

## Step 2 — Grant `super_admin` Allowlist Access in `public.admin_users`

Run the following SQL in the **Supabase SQL Editor** (or via an authorized operator `psql` session using `DIRECT_DATABASE_URL`), replacing the placeholders carefully:

```sql
INSERT INTO public.admin_users (
  id,
  email,
  full_name,
  role,
  is_active
) VALUES (
  '<AUTH_USER_UUID>'::uuid,
  lower(trim('<ADMIN_EMAIL>')),
  '<ADMIN_FULL_NAME>',
  'super_admin',
  true
);
```

Notes:
- `id` **must** equal the Supabase `auth.users.id` UUID created in Step 1.
- `email` must be lowercase and trimmed (`admin_users_email_lowercase_chk`).
- `full_name` must be non-empty (`admin_users_full_name_nonempty_chk`).

## Step 3 — Verify Bootstrap State

Confirm the record exists cleanly (read-only):

```sql
SELECT id, role, is_active, created_at
FROM public.admin_users
WHERE id = '<AUTH_USER_UUID>'::uuid;
```

## Revoking or Rotating an Administrator

To revoke an administrator immediately without waiting for JWT expiry:

```sql
UPDATE public.admin_users
SET is_active = false
WHERE id = '<AUTH_USER_UUID>'::uuid;
```

`requireAdminSession()` enforces `is_active = true` on every server request and fails closed immediately.
