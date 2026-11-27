import type { Metadata } from "next";
import Link from "next/link";
import { AdminServiceUnavailable } from "@/components/admin/AdminServiceUnavailable";
import { AdminShell } from "@/components/admin/AdminShell";
import { requireAdminPageSession } from "@/lib/auth/admin-page";
import { ADMIN_ROLE_LABELS } from "@/lib/registration/admin-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Overview",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminOverviewPage() {
  const authResult = await requireAdminPageSession();

  if (authResult.status === "unavailable") {
    return <AdminServiceUnavailable message={authResult.message} />;
  }

  const { viewer } = authResult;
  const isSuperAdmin = viewer.role === "super_admin";

  return (
    <AdminShell viewer={viewer} activeNav="overview">
      <div className="space-y-8">
        <section className="flex flex-wrap items-end justify-between gap-6 border-b border-hairline pb-6">
          <div>
            <p className="type-eyebrow text-ink-secondary">
              Admissions Administration
            </p>
            <h1 className="type-h2 mt-2 text-ink">Forum Overview</h1>
            <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
              Review submitted delegate credentials, inspect audit trails, and
              record curated admission decisions.
            </p>
          </div>

          <Link
            href="/admin/registrations"
            className="inline-flex min-h-[44px] items-center justify-center border border-plum bg-plum px-6 py-2.5 text-xs font-medium tracking-[0.1em] uppercase text-white transition-colors hover:border-accent hover:bg-accent"
          >
            Review Registrations
          </Link>
        </section>

        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="border border-hairline bg-surface p-6 lg:col-span-7">
            <p className="type-eyebrow text-ink-secondary">Review Queues</p>
            <h2 className="type-h3 mt-2 text-ink">Direct Queue Access</h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Open a pre-filtered registration queue to review pending applications
              or audit prior decisions.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Link
                href="/admin/registrations?status=pending_review"
                className="border border-control-border bg-canvas p-4 transition-colors hover:border-plum hover:bg-lavender"
              >
                <p className="text-xs font-medium tracking-[0.08em] uppercase text-ink">
                  Pending review
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Submissions awaiting decision
                </p>
              </Link>

              <Link
                href="/admin/registrations?status=approved"
                className="border border-control-border bg-canvas p-4 transition-colors hover:border-plum hover:bg-lavender"
              >
                <p className="text-xs font-medium tracking-[0.08em] uppercase text-ink">
                  Approved
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Confirmed forum delegates
                </p>
              </Link>

              <Link
                href="/admin/registrations?status=declined"
                className="border border-control-border bg-canvas p-4 transition-colors hover:border-plum hover:bg-lavender"
              >
                <p className="text-xs font-medium tracking-[0.08em] uppercase text-ink">
                  Declined
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Declined applications
                </p>
              </Link>
            </div>

            <p className="mt-5 border-t border-hairline pt-4 text-xs text-ink-secondary">
              Summary counts by status are omitted here because no dedicated
              server-side summary endpoint exists yet; paginated counts remain
              available directly in the Registrations queue.
            </p>
          </div>

          <div className="border border-hairline bg-surface p-6 lg:col-span-5">
            <p className="type-eyebrow text-ink-secondary">Verified Session</p>
            <h2 className="type-h3 mt-2 text-ink">{viewer.fullName}</h2>
            <p className="mt-1 text-xs text-ink-secondary">{viewer.email}</p>

            <dl className="mt-5 space-y-3 border-t border-hairline pt-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-xs tracking-[0.08em] uppercase text-ink-secondary">
                  Assigned role
                </dt>
                <dd className="font-medium text-ink">
                  {ADMIN_ROLE_LABELS[viewer.role]}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-xs tracking-[0.08em] uppercase text-ink-secondary">
                  Review decisions
                </dt>
                <dd className="text-ink">Approve / Decline permitted</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-xs tracking-[0.08em] uppercase text-ink-secondary">
                  CSV export
                </dt>
                <dd className="text-ink">
                  {isSuperAdmin ? "Authorized" : "Restricted to Super Admin"}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
