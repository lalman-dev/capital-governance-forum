import type { Metadata } from "next";
import { AdminServiceUnavailable } from "@/components/admin/AdminServiceUnavailable";
import { AdminShell } from "@/components/admin/AdminShell";
import { RegistrationListClient } from "@/components/admin/RegistrationListClient";
import { requireAdminPageSession } from "@/lib/auth/admin-page";
import type {
  AdminSortField,
  AdminSortOrder,
  RegistrationStatus,
} from "@/lib/registration/admin-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Registrations",
  robots: {
    index: false,
    follow: false,
  },
};

const VALID_STATUSES = new Set<RegistrationStatus>([
  "pending_review",
  "approved",
  "declined",
]);
const VALID_SORT_FIELDS = new Set<AdminSortField>([
  "createdAt",
  "status",
  "organization",
  "lastName",
  "reviewedAt",
]);
const VALID_SORT_ORDERS = new Set<AdminSortOrder>(["asc", "desc"]);
const VALID_PAGE_SIZES = new Set([10, 25, 50, 100]);

function readSingleParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminRegistrationsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const authResult = await requireAdminPageSession();

  if (authResult.status === "unavailable") {
    return <AdminServiceUnavailable message={authResult.message} />;
  }

  const resolvedParams = searchParams ? await searchParams : {};
  const rawStatus = readSingleParam(resolvedParams.status);
  const rawSearch = readSingleParam(resolvedParams.search);
  const rawSortBy = readSingleParam(resolvedParams.sortBy);
  const rawSortOrder = readSingleParam(resolvedParams.sortOrder);
  const rawPage = Number(readSingleParam(resolvedParams.page));
  const rawPageSize = Number(readSingleParam(resolvedParams.pageSize));

  const initialStatus =
    rawStatus && VALID_STATUSES.has(rawStatus as RegistrationStatus)
      ? (rawStatus as RegistrationStatus)
      : "";
  const initialSearch = rawSearch ? rawSearch.trim().slice(0, 120) : "";
  const initialSortBy =
    rawSortBy && VALID_SORT_FIELDS.has(rawSortBy as AdminSortField)
      ? (rawSortBy as AdminSortField)
      : "createdAt";
  const initialSortOrder =
    rawSortOrder && VALID_SORT_ORDERS.has(rawSortOrder as AdminSortOrder)
      ? (rawSortOrder as AdminSortOrder)
      : "desc";
  const initialPage =
    Number.isSafeInteger(rawPage) && rawPage >= 1 && rawPage <= 10_000
      ? rawPage
      : 1;
  const initialPageSize = VALID_PAGE_SIZES.has(rawPageSize) ? rawPageSize : 25;

  return (
    <AdminShell viewer={authResult.viewer} activeNav="registrations">
      <RegistrationListClient
        viewerRole={authResult.viewer.role}
        initialStatus={initialStatus}
        initialSearch={initialSearch}
        initialPage={initialPage}
        initialPageSize={initialPageSize}
        initialSortBy={initialSortBy}
        initialSortOrder={initialSortOrder}
      />
    </AdminShell>
  );
}
