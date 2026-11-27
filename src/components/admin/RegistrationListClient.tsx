"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { StatusBadge } from "@/components/admin/StatusBadge";
import {
  extractCsvFilename,
  formatAdminTimestamp,
  readApiErrorMessage,
  type AdminPaginationMeta,
  type AdminRegistrationListItem,
  type AdminRegistrationListResponse,
  type AdminRole,
  type AdminSortField,
  type AdminSortOrder,
  type RegistrationStatus,
} from "@/lib/registration/admin-client";

export interface RegistrationListClientProps {
  viewerRole: AdminRole;
  initialStatus?: RegistrationStatus | "";
  initialSearch?: string;
  initialPage?: number;
  initialPageSize?: number;
  initialSortBy?: AdminSortField;
  initialSortOrder?: AdminSortOrder;
  searchDebounceMs?: number;
}

const DEFAULT_PAGE_SIZE = 25;
const DEFAULT_SORT_BY: AdminSortField = "createdAt";
const DEFAULT_SORT_ORDER: AdminSortOrder = "desc";

export function RegistrationListClient({
  viewerRole,
  initialStatus = "",
  initialSearch = "",
  initialPage = 1,
  initialPageSize = DEFAULT_PAGE_SIZE,
  initialSortBy = DEFAULT_SORT_BY,
  initialSortOrder = DEFAULT_SORT_ORDER,
  searchDebounceMs = 300,
}: RegistrationListClientProps) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  const searchId = useId();
  const statusId = useId();
  const sortById = useId();
  const sortOrderId = useId();
  const pageSizeId = useId();

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch.trim());
  const [statusFilter, setStatusFilter] = useState<RegistrationStatus | "">(
    initialStatus,
  );
  const [sortBy, setSortBy] = useState<AdminSortField>(initialSortBy);
  const [sortOrder, setSortOrder] = useState<AdminSortOrder>(initialSortOrder);
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [reloadCounter, setReloadCounter] = useState(0);

  const [items, setItems] = useState<AdminRegistrationListItem[]>([]);
  const [pagination, setPagination] = useState<AdminPaginationMeta>({
    page: initialPage,
    pageSize: initialPageSize,
    totalItems: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const requestIdRef = useRef(0);

  // Debounce search query and return to page 1 when search text changes
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) {
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, searchDebounceMs);

    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch, searchDebounceMs]);

  useEffect(() => {
    const currentRequestId = ++requestIdRef.current;
    const controller = new AbortController();

    async function loadRegistrations() {
      setLoading(true);
      setErrorMessage(null);

      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortOrder,
      });
      if (statusFilter) {
        params.set("status", statusFilter);
      }
      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      try {
        const response = await fetch(
          `/api/admin/registrations?${params.toString()}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (controller.signal.aborted || currentRequestId !== requestIdRef.current) {
          return;
        }

        if (response.status === 401) {
          setErrorMessage("Your administrator session has expired. Redirecting to sign in.");
          setLoading(false);
          routerRef.current.replace("/admin/login");
          return;
        }

        if (!response.ok) {
          const message = await readApiErrorMessage(
            response,
            response.status === 429
              ? "Too many requests. Please wait a moment and retry."
              : "Unable to load registrations.",
          );
          setErrorMessage(message);
          setLoading(false);
          return;
        }

        const payload = (await response.json()) as AdminRegistrationListResponse;
        if (controller.signal.aborted || currentRequestId !== requestIdRef.current) {
          return;
        }

        setItems(Array.isArray(payload.data) ? payload.data : []);
        setPagination(
          payload.pagination ?? {
            page,
            pageSize,
            totalItems: 0,
            totalPages: 0,
          },
        );
        setLoading(false);
      } catch (error) {
        if (
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError") ||
          currentRequestId !== requestIdRef.current
        ) {
          return;
        }
        setErrorMessage("Network error while loading registrations. Please retry.");
        setLoading(false);
      }
    }

    void loadRegistrations();

    return () => {
      controller.abort();
    };
  }, [page, pageSize, statusFilter, debouncedSearch, sortBy, sortOrder, reloadCounter]);

  const hasActiveFilters = Boolean(
    statusFilter ||
      searchInput.trim() ||
      sortBy !== DEFAULT_SORT_BY ||
      sortOrder !== DEFAULT_SORT_ORDER ||
      page > 1,
  );

  function handleClearFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("");
    setSortBy(DEFAULT_SORT_BY);
    setSortOrder(DEFAULT_SORT_ORDER);
    setPage(1);
    setExportError(null);
    setExportMessage(null);
  }

  async function handleExportCsv() {
    if (viewerRole !== "super_admin" || isExporting) return;

    setIsExporting(true);
    setExportError(null);
    setExportMessage(null);

    const params = new URLSearchParams();
    if (statusFilter) {
      params.set("status", statusFilter);
    }
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }
    const queryString = params.toString();
    const url = queryString
      ? `/api/admin/registrations/export?${queryString}`
      : "/api/admin/registrations/export";

    try {
      const response = await fetch(url, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (response.status === 401) {
        setExportError("Session expired. Redirecting to sign in.");
        setIsExporting(false);
        router.replace("/admin/login");
        return;
      }

      if (!response.ok) {
        const message = await readApiErrorMessage(
          response,
          response.status === 403
            ? "CSV export requires super administrator permissions."
            : "Unable to export registrations CSV.",
        );
        setExportError(message);
        setIsExporting(false);
        return;
      }

      const blob = await response.blob();
      const filename = extractCsvFilename(
        response.headers.get("content-disposition"),
      );
      const rowCount = response.headers.get("x-export-row-count");
      const hasMore = response.headers.get("x-export-has-more") === "true";

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objectUrl);

      setExportMessage(
        rowCount
          ? hasMore
            ? `Downloaded ${rowCount} registrations (additional pages available via API pagination).`
            : `Downloaded ${rowCount} ${rowCount === "1" ? "registration" : "registrations"}.`
          : "CSV export downloaded.",
      );
      setIsExporting(false);
    } catch {
      setExportError("Network error while exporting CSV. Please retry.");
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="type-eyebrow text-ink-secondary">Admissions Queue</p>
          <h1 className="type-h2 mt-2 text-ink">Delegate Registrations</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {viewerRole === "super_admin" && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExporting}
              className="cursor-pointer border border-plum bg-plum px-4 py-2.5 text-xs font-medium tracking-[0.08em] uppercase text-white transition-colors hover:border-accent hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isExporting ? "Exporting CSV…" : "Export CSV"}
            </button>
          )}
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="border border-error bg-error/5 px-4 py-3 text-sm text-error"
        >
          {exportError}
        </div>
      )}

      {exportMessage && (
        <div
          role="status"
          aria-live="polite"
          className="border border-plum/40 bg-lavender px-4 py-3 text-sm text-plum"
        >
          {exportMessage}
        </div>
      )}

      {/* Filter & sort bar */}
      <section
        aria-label="Filter and sort registrations"
        className="border border-hairline bg-surface p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <label
              htmlFor={searchId}
              className="block text-[11px] font-medium tracking-[0.1em] uppercase text-ink-secondary"
            >
              Search
            </label>
            <input
              id={searchId}
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              maxLength={120}
              placeholder="Reference, name, email, or organization"
              className="mt-1.5 w-full border border-control-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-secondary/60 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor={statusId}
              className="block text-[11px] font-medium tracking-[0.1em] uppercase text-ink-secondary"
            >
              Status
            </label>
            <select
              id={statusId}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as RegistrationStatus | "");
                setPage(1);
              }}
              className="mt-1.5 w-full border border-control-border bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="">All statuses</option>
              <option value="pending_review">Pending review</option>
              <option value="approved">Approved</option>
              <option value="declined">Declined</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor={sortById}
              className="block text-[11px] font-medium tracking-[0.1em] uppercase text-ink-secondary"
            >
              Sort field
            </label>
            <select
              id={sortById}
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as AdminSortField);
                setPage(1);
              }}
              className="mt-1.5 w-full border border-control-border bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="createdAt">Submitted date</option>
              <option value="status">Status</option>
              <option value="organization">Organization</option>
              <option value="lastName">Last name</option>
              <option value="reviewedAt">Reviewed date</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor={sortOrderId}
              className="block text-[11px] font-medium tracking-[0.1em] uppercase text-ink-secondary"
            >
              Order
            </label>
            <select
              id={sortOrderId}
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as AdminSortOrder);
                setPage(1);
              }}
              className="mt-1.5 w-full border border-control-border bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <label
              htmlFor={pageSizeId}
              className="block text-[11px] font-medium tracking-[0.1em] uppercase text-ink-secondary"
            >
              Rows
            </label>
            <select
              id={pageSizeId}
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="mt-1.5 w-full border border-control-border bg-surface px-2.5 py-2 text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
            >
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3 text-xs text-ink-secondary">
          <p className="tabular-nums">
            {loading
              ? "Loading registrations…"
              : `${pagination.totalItems} matching ${pagination.totalItems === 1 ? "registration" : "registrations"}`}
          </p>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="cursor-pointer border border-control-border bg-surface px-3 py-1 text-[11px] font-medium tracking-[0.08em] uppercase text-ink hover:border-ink hover:bg-lavender"
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* Error state */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 border border-error bg-error/5 px-5 py-4 text-sm text-error"
        >
          <p>{errorMessage}</p>
          <button
            type="button"
            onClick={() => setReloadCounter((c) => c + 1)}
            className="cursor-pointer border border-error bg-surface px-3.5 py-1.5 text-xs font-medium tracking-[0.08em] uppercase text-error hover:bg-error hover:text-white"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div
          aria-busy="true"
          aria-label="Loading registrations"
          className="border border-hairline bg-surface p-5"
        >
          <div className="space-y-3">
            {[1, 2, 3, 4].map((skeletonRow) => (
              <div
                key={skeletonRow}
                className="h-11 w-full animate-pulse border border-hairline bg-canvas"
              />
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && !errorMessage && items.length === 0 && (
        <div className="border border-hairline bg-surface px-6 py-12 text-center">
          <p className="type-h3 text-ink">No matching registrations</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-secondary">
            {hasActiveFilters
              ? "No records match the current search query or status filter."
              : "No delegate registrations have been recorded yet."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-5 cursor-pointer border border-control-border bg-surface px-4 py-2 text-xs font-medium tracking-[0.08em] uppercase text-ink hover:border-ink hover:bg-lavender"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Loaded records: responsive mobile cards + desktop table */}
      {!loading && !errorMessage && items.length > 0 && (
        <>
          <div className="space-y-3 md:hidden">
            {items.map((item) => (
              <article
                key={item.id}
                className="border border-hairline bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium tabular-nums text-ink-secondary">
                      {item.referenceCode}
                    </p>
                    <h2 className="mt-1 text-base font-medium text-ink">
                      {item.fullName}
                    </h2>
                    <p className="text-xs text-ink-secondary">{item.email}</p>
                  </div>
                  <StatusBadge status={item.status} />
                </div>

                <dl className="mt-3 grid grid-cols-1 gap-1.5 border-t border-hairline pt-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-secondary">Organization</dt>
                    <dd className="text-right font-medium text-ink">{item.organization}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-secondary">Submitted</dt>
                    <dd className="text-right tabular-nums text-ink-secondary">
                      {formatAdminTimestamp(item.createdAt)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <Link
                    href={`/admin/registrations/${item.id}`}
                    className="inline-flex w-full items-center justify-center border border-control-border bg-surface px-3 py-2 text-xs font-medium tracking-[0.08em] uppercase text-ink hover:border-plum hover:bg-lavender"
                  >
                    Review record
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto border border-hairline bg-surface md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-[11px] font-medium tracking-[0.1em] uppercase text-ink-secondary">
                  <th scope="col" className="px-4 py-3">
                    Reference
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Delegate
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Organization &amp; Role
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Country / Sector
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Submitted
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-canvas/60">
                    <td className="px-4 py-3.5 align-top font-medium whitespace-nowrap tabular-nums text-ink">
                      {item.referenceCode}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-medium text-ink">{item.fullName}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{item.email}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="text-ink">{item.organization}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{item.jobTitle}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="text-ink">{item.country}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{item.industry}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs whitespace-nowrap tabular-nums text-ink-secondary">
                      {formatAdminTimestamp(item.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top whitespace-nowrap">
                      <Link
                        href={`/admin/registrations/${item.id}`}
                        className="inline-block border border-control-border bg-surface px-3 py-1.5 text-xs font-medium tracking-[0.08em] uppercase text-ink transition-colors hover:border-plum hover:bg-lavender"
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <nav
            aria-label="Registration list pagination"
            className="flex flex-wrap items-center justify-between gap-4 border border-hairline bg-surface px-4 py-3 text-xs text-ink-secondary"
          >
            <p className="tabular-nums">
              Page {pagination.page} of {Math.max(1, pagination.totalPages)}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="cursor-pointer border border-control-border bg-surface px-3.5 py-1.5 text-xs font-medium tracking-[0.08em] uppercase text-ink hover:border-ink hover:bg-lavender disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={
                  pagination.totalPages === 0 ||
                  pagination.page >= pagination.totalPages
                }
                onClick={() => setPage((p) => p + 1)}
                className="cursor-pointer border border-control-border bg-surface px-3.5 py-1.5 text-xs font-medium tracking-[0.08em] uppercase text-ink hover:border-ink hover:bg-lavender disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
