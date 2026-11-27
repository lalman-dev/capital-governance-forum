import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { getAuthenticatedViewerIfPresent } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Administrator Sign In",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLoginPage() {
  const existingViewer = await getAuthenticatedViewerIfPresent();
  if (existingViewer) {
    redirect("/admin/registrations");
  }

  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col justify-center bg-canvas px-5 py-12 text-ink"
    >
      <div className="mx-auto w-full max-w-md border border-hairline bg-surface p-7 sm:p-9">
        <p className="type-eyebrow text-ink-secondary">
          Capital Governance Forum
        </p>
        <h1 className="type-h2 mt-2 text-ink">Admissions Console</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Authorized forum administrators only. Sign in with your institutional
          credentials to review delegate registrations.
        </p>

        <div className="mt-8 border-t border-hairline pt-6">
          <AdminLoginForm />
        </div>

        <p className="mt-6 border-t border-hairline pt-4 text-xs text-ink-secondary">
          Access is restricted to active allowlisted administrators. Public
          delegate invitations remain managed on the main forum portal.
        </p>
      </div>
    </main>
  );
}
