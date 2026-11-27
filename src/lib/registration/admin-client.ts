export type RegistrationStatus = "pending_review" | "approved" | "declined";
export type AdminRole = "super_admin" | "reviewer";
export type AdminSortField =
  | "createdAt"
  | "status"
  | "organization"
  | "lastName"
  | "reviewedAt";
export type AdminSortOrder = "asc" | "desc";

export interface AdminRegistrationListItem {
  id: string;
  referenceCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  organization: string;
  jobTitle: string;
  country: string;
  industry: string;
  status: RegistrationStatus;
  reviewedByAdminId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminRegistrationDetail extends AdminRegistrationListItem {
  phoneCountryCode: string | null;
  phone: string | null;
  formattedPhone: string;
  allowedNextStatuses: RegistrationStatus[];
  privacyConsent: boolean;
  privacyPolicyVersion: string;
  consentRecordedAt: string;
  internalNotes: string | null;
}

export interface AdminAuditLogEntry {
  id: string;
  actorAdminId: string | null;
  actorType: string;
  action: string;
  previousStatus: RegistrationStatus | null;
  newStatus: RegistrationStatus | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface AdminPaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface AdminRegistrationListResponse {
  success: boolean;
  data: AdminRegistrationListItem[];
  pagination: AdminPaginationMeta;
  filters: {
    status: RegistrationStatus | null;
    search: string | null;
    sortBy: AdminSortField;
    sortOrder: AdminSortOrder;
  };
  error?: string;
}

export interface AdminRegistrationDetailResponse {
  success: boolean;
  data?: {
    registration: AdminRegistrationDetail;
    auditLogs: AdminAuditLogEntry[];
  };
  error?: string;
}

export interface AdminStatusUpdateResponse {
  success: boolean;
  data?: {
    registration: AdminRegistrationDetail;
  };
  error?: string;
}

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  pending_review: "Pending review",
  approved: "Approved",
  declined: "Declined",
};

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  reviewer: "Reviewer",
};

export function formatAdminTimestamp(isoValue: string | null | undefined): string {
  if (!isoValue) return "—";
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(parsed) + " UTC";
}

export async function readApiErrorMessage(
  response: Response,
  fallbackMessage: string,
): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload.error === "string" && payload.error.trim().length > 0) {
      return payload.error;
    }
  } catch {
    // Response was not JSON; fall back safely
  }
  return fallbackMessage;
}

export function extractCsvFilename(
  contentDisposition: string | null,
  fallbackFilename = "cgf-registrations-export.csv",
): string {
  if (!contentDisposition) return fallbackFilename;
  const match = /filename="([a-zA-Z0-9._-]+)"/.exec(contentDisposition);
  return match?.[1] ?? fallbackFilename;
}
