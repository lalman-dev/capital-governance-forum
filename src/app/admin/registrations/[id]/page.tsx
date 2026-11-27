import type { Metadata } from "next";
import { AdminServiceUnavailable } from "@/components/admin/AdminServiceUnavailable";
import { AdminShell } from "@/components/admin/AdminShell";
import { RegistrationDetailClient } from "@/components/admin/RegistrationDetailClient";
import { requireAdminPageSession } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Registration Review",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminRegistrationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const authResult = await requireAdminPageSession();

  if (authResult.status === "unavailable") {
    return <AdminServiceUnavailable message={authResult.message} />;
  }

  const { id } = await params;

  return (
    <AdminShell viewer={authResult.viewer} activeNav="registrations">
      <RegistrationDetailClient registrationId={id} />
    </AdminShell>
  );
}
