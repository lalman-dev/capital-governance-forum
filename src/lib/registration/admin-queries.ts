import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  or,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import {
  registrationAuditLogs,
  registrations,
  type RegistrationAuditLogRow,
  type RegistrationRow,
} from "@/db/schema";
import {
  getAllowedNextStatuses,
  REGISTRATION_STATUSES,
  type RegistrationStatus,
} from "@/lib/registration/lifecycle";
import {
  formatDelegateFullName,
  formatDelegatePhone,
  stripControlChars,
} from "@/lib/registration/validation";
import { serializeCsvRow } from "@/lib/security/csv";

export const ADMIN_LIST_DEFAULT_PAGE = 1;
export const ADMIN_LIST_MAX_PAGE = 10_000;
export const ADMIN_LIST_DEFAULT_PAGE_SIZE = 25;
export const ADMIN_LIST_MAX_PAGE_SIZE = 100;

export const ADMIN_EXPORT_DEFAULT_PAGE = 1;
export const ADMIN_EXPORT_MAX_PAGE = 10_000;
export const ADMIN_EXPORT_DEFAULT_PAGE_SIZE = 1_000;
export const ADMIN_EXPORT_MAX_PAGE_SIZE = 5_000;

export const ADMIN_DETAIL_MAX_AUDIT_LOGS = 100;
export const MAX_ADMIN_SEARCH_LENGTH = 120;
export const MAX_INTERNAL_NOTES_LENGTH = 2_000;

export const ADMIN_LIST_SORT_FIELDS = [
  "createdAt",
  "status",
  "organization",
  "lastName",
  "reviewedAt",
] as const;
export type AdminRegistrationSortField = (typeof ADMIN_LIST_SORT_FIELDS)[number];

export const ADMIN_LIST_SORT_ORDERS = ["asc", "desc"] as const;
export type AdminSortOrder = (typeof ADMIN_LIST_SORT_ORDERS)[number];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Strips null bytes and unsafe ASCII control characters from admin notes
 * while preserving line breaks and tabs.
 */
function stripUnsafeNoteControlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export const adminRegistrationStatusUpdateSchema = z
  .object({
    status: z.enum(["approved", "declined"], {
      error: "Status must be 'approved' or 'declined'.",
    }),
    internalNotes: z
      .string()
      .transform(stripUnsafeNoteControlChars)
      .pipe(
        z
          .string()
          .max(
            MAX_INTERNAL_NOTES_LENGTH,
            `Internal notes must be at most ${MAX_INTERNAL_NOTES_LENGTH} characters`,
          ),
      )
      .optional(),
  })
  .strict();

export type AdminRegistrationStatusUpdateInput = z.infer<
  typeof adminRegistrationStatusUpdateSchema
>;

export interface ParsedAdminListQuery {
  page: number;
  pageSize: number;
  status?: RegistrationStatus;
  search?: string;
  sortBy: AdminRegistrationSortField;
  sortOrder: AdminSortOrder;
}

export interface ParsedAdminExportQuery {
  page: number;
  pageSize: number;
  status?: RegistrationStatus;
  search?: string;
}

const optionalSearchSchema = z
  .string()
  .transform(stripControlChars)
  .pipe(z.string().max(MAX_ADMIN_SEARCH_LENGTH))
  .transform((val) => (val === "" ? undefined : val))
  .optional();

const optionalStatusSchema = z
  .string()
  .transform(stripControlChars)
  .transform((val) => (val === "" ? undefined : val))
  .refine(
    (val) =>
      val === undefined ||
      (REGISTRATION_STATUSES as readonly string[]).includes(val),
    { message: "Invalid registration status filter" },
  )
  .transform((val) => val as RegistrationStatus | undefined)
  .optional();

function parsePositiveIntParam(
  raw: string | null,
  defaultValue: number,
  maxValue: number,
): number | null {
  if (raw === null || raw.trim() === "") {
    return defaultValue;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maxValue) {
    return null;
  }
  return parsed;
}

export function parseAdminListQuery(url: URL): ParsedAdminListQuery | null {
  const page = parsePositiveIntParam(
    url.searchParams.get("page"),
    ADMIN_LIST_DEFAULT_PAGE,
    ADMIN_LIST_MAX_PAGE,
  );
  const pageSize = parsePositiveIntParam(
    url.searchParams.get("pageSize"),
    ADMIN_LIST_DEFAULT_PAGE_SIZE,
    ADMIN_LIST_MAX_PAGE_SIZE,
  );
  if (page === null || pageSize === null) {
    return null;
  }

  const statusResult = optionalStatusSchema.safeParse(
    url.searchParams.get("status") ?? undefined,
  );
  if (!statusResult.success) {
    return null;
  }

  const searchResult = optionalSearchSchema.safeParse(
    url.searchParams.get("search") ?? undefined,
  );
  if (!searchResult.success) {
    return null;
  }

  const rawSortBy = url.searchParams.get("sortBy") ?? "createdAt";
  const sortByResult = z.enum(ADMIN_LIST_SORT_FIELDS).safeParse(rawSortBy);
  if (!sortByResult.success) {
    return null;
  }

  const rawSortOrder = url.searchParams.get("sortOrder") ?? "desc";
  const sortOrderResult = z.enum(ADMIN_LIST_SORT_ORDERS).safeParse(rawSortOrder);
  if (!sortOrderResult.success) {
    return null;
  }

  return {
    page,
    pageSize,
    status: statusResult.data,
    search: searchResult.data,
    sortBy: sortByResult.data,
    sortOrder: sortOrderResult.data,
  };
}

export function parseAdminExportQuery(url: URL): ParsedAdminExportQuery | null {
  const page = parsePositiveIntParam(
    url.searchParams.get("page"),
    ADMIN_EXPORT_DEFAULT_PAGE,
    ADMIN_EXPORT_MAX_PAGE,
  );
  const pageSize = parsePositiveIntParam(
    url.searchParams.get("pageSize"),
    ADMIN_EXPORT_DEFAULT_PAGE_SIZE,
    ADMIN_EXPORT_MAX_PAGE_SIZE,
  );
  if (page === null || pageSize === null) {
    return null;
  }

  const statusResult = optionalStatusSchema.safeParse(
    url.searchParams.get("status") ?? undefined,
  );
  if (!statusResult.success) {
    return null;
  }

  const searchResult = optionalSearchSchema.safeParse(
    url.searchParams.get("search") ?? undefined,
  );
  if (!searchResult.success) {
    return null;
  }

  return {
    page,
    pageSize,
    status: statusResult.data,
    search: searchResult.data,
  };
}

export function escapeSqlLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function buildRegistrationWhereClause(filters: {
  status?: RegistrationStatus;
  search?: string;
}): SQL | undefined {
  const clauses: SQL[] = [];

  if (filters.status) {
    clauses.push(eq(registrations.status, filters.status));
  }

  if (filters.search) {
    const pattern = `%${escapeSqlLikePattern(filters.search)}%`;
    const searchPredicate = or(
      ilike(registrations.referenceCode, pattern),
      ilike(registrations.firstName, pattern),
      ilike(registrations.lastName, pattern),
      ilike(registrations.emailNormalized, pattern),
      ilike(registrations.organization, pattern),
    );
    if (searchPredicate) {
      clauses.push(searchPredicate);
    }
  }

  if (clauses.length === 0) {
    return undefined;
  }
  return clauses.length === 1 ? clauses[0] : and(...clauses);
}

const SORT_COLUMN_MAP: Record<AdminRegistrationSortField, typeof registrations[keyof typeof registrations["_"]["columns"]]> = {
  createdAt: registrations.createdAt,
  status: registrations.status,
  organization: registrations.organization,
  lastName: registrations.lastName,
  reviewedAt: registrations.reviewedAt,
};

export function buildRegistrationOrderBy(
  sortBy: AdminRegistrationSortField,
  sortOrder: AdminSortOrder,
): SQL[] {
  const column = SORT_COLUMN_MAP[sortBy];
  const primary = sortOrder === "asc" ? asc(column) : desc(column);

  if (sortBy === "createdAt") {
    return [primary, asc(registrations.id)];
  }
  return [primary, desc(registrations.createdAt), asc(registrations.id)];
}

export const LIST_REGISTRATION_COLUMNS = {
  id: registrations.id,
  referenceCode: registrations.referenceCode,
  firstName: registrations.firstName,
  lastName: registrations.lastName,
  email: registrations.email,
  organization: registrations.organization,
  jobTitle: registrations.jobTitle,
  country: registrations.country,
  industry: registrations.industry,
  status: registrations.status,
  reviewedByAdminId: registrations.reviewedByAdminId,
  reviewedAt: registrations.reviewedAt,
  createdAt: registrations.createdAt,
  updatedAt: registrations.updatedAt,
} as const;

export type SelectedListRegistrationRow = Pick<
  RegistrationRow,
  keyof typeof LIST_REGISTRATION_COLUMNS
>;

export const DETAIL_REGISTRATION_COLUMNS = {
  ...LIST_REGISTRATION_COLUMNS,
  phoneCountryCode: registrations.phoneCountryCode,
  phone: registrations.phone,
  privacyConsent: registrations.privacyConsent,
  privacyPolicyVersion: registrations.privacyPolicyVersion,
  consentRecordedAt: registrations.consentRecordedAt,
  internalNotes: registrations.internalNotes,
} as const;

export type SelectedDetailRegistrationRow = Pick<
  RegistrationRow,
  keyof typeof DETAIL_REGISTRATION_COLUMNS
>;

export const AUDIT_LOG_COLUMNS = {
  id: registrationAuditLogs.id,
  actorAdminId: registrationAuditLogs.actorAdminId,
  actorType: registrationAuditLogs.actorType,
  action: registrationAuditLogs.action,
  previousStatus: registrationAuditLogs.previousStatus,
  newStatus: registrationAuditLogs.newStatus,
  metadata: registrationAuditLogs.metadata,
  createdAt: registrationAuditLogs.createdAt,
} as const;

export type SelectedAuditLogRow = Pick<
  RegistrationAuditLogRow,
  keyof typeof AUDIT_LOG_COLUMNS
>;

export const EXPORT_REGISTRATION_COLUMNS = {
  referenceCode: registrations.referenceCode,
  status: registrations.status,
  firstName: registrations.firstName,
  lastName: registrations.lastName,
  email: registrations.email,
  phoneCountryCode: registrations.phoneCountryCode,
  phone: registrations.phone,
  organization: registrations.organization,
  jobTitle: registrations.jobTitle,
  country: registrations.country,
  industry: registrations.industry,
  privacyConsent: registrations.privacyConsent,
  privacyPolicyVersion: registrations.privacyPolicyVersion,
  consentRecordedAt: registrations.consentRecordedAt,
  reviewedAt: registrations.reviewedAt,
  createdAt: registrations.createdAt,
} as const;

export type SelectedExportRegistrationRow = Pick<
  RegistrationRow,
  keyof typeof EXPORT_REGISTRATION_COLUMNS
>;

export interface AdminRegistrationListItemDto {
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

export interface AdminRegistrationDetailDto extends AdminRegistrationListItemDto {
  phoneCountryCode: string | null;
  phone: string | null;
  formattedPhone: string;
  allowedNextStatuses: RegistrationStatus[];
  privacyConsent: boolean;
  privacyPolicyVersion: string;
  consentRecordedAt: string;
  internalNotes: string | null;
}

export interface AdminAuditLogEntryDto {
  id: string;
  actorAdminId: string | null;
  actorType: string;
  action: string;
  previousStatus: RegistrationStatus | null;
  newStatus: RegistrationStatus | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

function toIsoTimestamp(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toAdminRegistrationListItemDto(
  row: SelectedListRegistrationRow,
): AdminRegistrationListItemDto {
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    firstName: row.firstName,
    lastName: row.lastName,
    fullName: formatDelegateFullName(row.firstName, row.lastName),
    email: row.email,
    organization: row.organization,
    jobTitle: row.jobTitle,
    country: row.country,
    industry: row.industry,
    status: row.status,
    reviewedByAdminId: row.reviewedByAdminId ?? null,
    reviewedAt: row.reviewedAt ? toIsoTimestamp(row.reviewedAt) : null,
    createdAt: toIsoTimestamp(row.createdAt),
    updatedAt: toIsoTimestamp(row.updatedAt),
  };
}

export function toAdminRegistrationDetailDto(
  row: SelectedDetailRegistrationRow,
): AdminRegistrationDetailDto {
  return {
    ...toAdminRegistrationListItemDto(row),
    phoneCountryCode: row.phoneCountryCode ?? null,
    phone: row.phone ?? null,
    formattedPhone: formatDelegatePhone(row.phoneCountryCode, row.phone),
    allowedNextStatuses: [...getAllowedNextStatuses(row.status)],
    privacyConsent: Boolean(row.privacyConsent),
    privacyPolicyVersion: row.privacyPolicyVersion,
    consentRecordedAt: toIsoTimestamp(row.consentRecordedAt),
    internalNotes: row.internalNotes ?? null,
  };
}

export function toAdminAuditLogEntryDto(
  row: SelectedAuditLogRow,
): AdminAuditLogEntryDto {
  return {
    id: row.id,
    actorAdminId: row.actorAdminId ?? null,
    actorType: row.actorType,
    action: row.action,
    previousStatus: row.previousStatus ?? null,
    newStatus: row.newStatus ?? null,
    metadata: row.metadata ?? {},
    createdAt: toIsoTimestamp(row.createdAt),
  };
}

export const CSV_EXPORT_HEADERS = [
  "Reference Code",
  "Status",
  "First Name",
  "Last Name",
  "Email",
  "Phone Country Code",
  "Phone",
  "Organization",
  "Job Title",
  "Country",
  "Industry",
  "Privacy Consent",
  "Privacy Policy Version",
  "Consent Recorded At",
  "Reviewed At",
  "Submitted At",
] as const;

export function buildRegistrationsCsvContent(
  rows: readonly SelectedExportRegistrationRow[],
): string {
  const lines = [serializeCsvRow(CSV_EXPORT_HEADERS)];
  for (const row of rows) {
    lines.push(
      serializeCsvRow([
        row.referenceCode,
        row.status,
        row.firstName,
        row.lastName,
        row.email,
        row.phoneCountryCode ?? "",
        row.phone ?? "",
        row.organization,
        row.jobTitle,
        row.country,
        row.industry,
        row.privacyConsent ? "yes" : "no",
        row.privacyPolicyVersion,
        toIsoTimestamp(row.consentRecordedAt),
        row.reviewedAt ? toIsoTimestamp(row.reviewedAt) : "",
        toIsoTimestamp(row.createdAt),
      ]),
    );
  }
  return lines.join("\r\n");
}

export interface ListRegistrationsResult {
  items: SelectedListRegistrationRow[];
  totalItems: number;
}

export interface RegistrationDetailResult {
  registration: SelectedDetailRegistrationRow;
  auditLogs: SelectedAuditLogRow[];
}

export interface ExportRegistrationsResult {
  rows: SelectedExportRegistrationRow[];
  hasMore: boolean;
}

export interface AdminRegistrationDbClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  select: (fields?: Record<string, any>) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  transaction: (fn: (tx: any) => Promise<RegistrationRow>) => Promise<RegistrationRow>;
}

export async function queryAdminRegistrationsList(
  db: AdminRegistrationDbClient,
  query: ParsedAdminListQuery,
): Promise<ListRegistrationsResult> {
  const whereClause = buildRegistrationWhereClause({
    status: query.status,
    search: query.search,
  });
  const orderByClauses = buildRegistrationOrderBy(query.sortBy, query.sortOrder);
  const offset = (query.page - 1) * query.pageSize;

  const [countRows, itemRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(registrations)
      .where(whereClause) as Promise<Array<{ total: number | string }>>,
    db
      .select(LIST_REGISTRATION_COLUMNS)
      .from(registrations)
      .where(whereClause)
      .orderBy(...orderByClauses)
      .limit(query.pageSize)
      .offset(offset) as Promise<SelectedListRegistrationRow[]>,
  ]);

  const totalItems = Number(countRows[0]?.total ?? 0);
  return {
    items: itemRows,
    totalItems: Number.isFinite(totalItems) ? totalItems : 0,
  };
}

export async function queryAdminRegistrationDetail(
  db: AdminRegistrationDbClient,
  registrationId: string,
): Promise<RegistrationDetailResult | null> {
  const rows = (await db
    .select(DETAIL_REGISTRATION_COLUMNS)
    .from(registrations)
    .where(eq(registrations.id, registrationId))
    .limit(1)) as SelectedDetailRegistrationRow[];

  const registration = rows[0];
  if (!registration) {
    return null;
  }

  const auditLogs = (await db
    .select(AUDIT_LOG_COLUMNS)
    .from(registrationAuditLogs)
    .where(eq(registrationAuditLogs.registrationId, registrationId))
    .orderBy(
      asc(registrationAuditLogs.createdAt),
      asc(registrationAuditLogs.id),
    )
    .limit(ADMIN_DETAIL_MAX_AUDIT_LOGS)) as SelectedAuditLogRow[];

  return {
    registration,
    auditLogs,
  };
}

export async function queryAdminRegistrationsExport(
  db: AdminRegistrationDbClient,
  query: ParsedAdminExportQuery,
): Promise<ExportRegistrationsResult> {
  const whereClause = buildRegistrationWhereClause({
    status: query.status,
    search: query.search,
  });
  const offset = (query.page - 1) * query.pageSize;

  const fetchedRows = (await db
    .select(EXPORT_REGISTRATION_COLUMNS)
    .from(registrations)
    .where(whereClause)
    .orderBy(desc(registrations.createdAt), asc(registrations.id))
    .limit(query.pageSize + 1)
    .offset(offset)) as SelectedExportRegistrationRow[];

  const hasMore = fetchedRows.length > query.pageSize;
  const rows = hasMore ? fetchedRows.slice(0, query.pageSize) : fetchedRows;

  return {
    rows,
    hasMore,
  };
}
