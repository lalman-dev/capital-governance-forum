"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { StatusBadge } from "@/components/admin/StatusBadge";
import {
  formatAdminTimestamp,
  readApiErrorMessage,
  REGISTRATION_STATUS_LABELS,
  type AdminAuditLogEntry,
  type AdminRegistrationDetail,
  type AdminRegistrationDetailResponse,
  type AdminStatusUpdateResponse,
} from "@/lib/registration/admin-client";

export type ReviewDecisionAction = "approved" | "declined";

export function RegistrationDetailClient({
  registrationId,
}: {
  registrationId: string;
}) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  const notesFieldId = useId();
  const requestIdRef = useRef(0);

  const [registration, setRegistration] = useState<AdminRegistrationDetail | null>(
    null,
  );
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  const [notesDraft, setNotesDraft] = useState("");

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadCounter, setReloadCounter] = useState(0);

  const [pendingAction, setPendingAction] = useState<ReviewDecisionAction | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [hasConcurrencyConflict, setHasConcurrencyConflict] = useState(false);

  useEffect(() => {
    const currentRequestId = ++requestIdRef.current;
    const controller = new AbortController();

    async function loadDetail() {
      setLoading(true);
      setLoadError(null);

      try {
        const response = await fetch(
          `/api/admin/registrations/${encodeURIComponent(registrationId)}`,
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
          setLoadError("Your administrator session has expired. Redirecting to sign in.");
          setLoading(false);
          routerRef.current.replace("/admin/login");
          return;
        }

        if (!response.ok) {
          const message = await readApiErrorMessage(
            response,
            response.status === 404
              ? "Registration not found."
              : "Unable to load registration details.",
          );
          setLoadError(message);
          setLoading(false);
          return;
        }

        const payload = (await response.json()) as AdminRegistrationDetailResponse;
        if (controller.signal.aborted || currentRequestId !== requestIdRef.current) {
          return;
        }

        if (!payload.data?.registration) {
          setLoadError("Registration details were unavailable.");
          setLoading(false);
          return;
        }

        setRegistration(payload.data.registration);
        setAuditLogs(
          Array.isArray(payload.data.auditLogs) ? payload.data.auditLogs : [],
        );
        setNotesDraft(payload.data.registration.internalNotes ?? "");
        setHasConcurrencyConflict(false);
        setLoading(false);
      } catch (error) {
        if (
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError") ||
          currentRequestId !== requestIdRef.current
        ) {
          return;
        }
        setLoadError("Network error while loading registration details.");
        setLoading(false);
      }
    }

    void loadDetail();

    return () => {
      controller.abort();
    };
  }, [registrationId, reloadCounter]);

  async function handleConfirmTransition() {
    if (!registration || !pendingAction || isSubmitting) return;

    setIsSubmitting(true);
    setActionError(null);
    setActionSuccess(null);
    setHasConcurrencyConflict(false);

    const requestBody: { status: ReviewDecisionAction; internalNotes?: string } = {
      status: pendingAction,
    };
    if (notesDraft !== (registration.internalNotes ?? "")) {
      requestBody.internalNotes = notesDraft;
    }

    try {
      const response = await fetch(
        `/api/admin/registrations/${encodeURIComponent(registration.id)}/status`,
        {
          method: "PATCH",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        },
      );

      if (response.status === 401) {
        setActionError("Your administrator session has expired. Redirecting to sign in.");
        setIsSubmitting(false);
        router.replace("/admin/login");
        return;
      }

      if (response.status === 409) {
        const message = await readApiErrorMessage(
          response,
          "Registration status changed concurrently; please reload and verify before retrying.",
        );
        setActionError(message);
        setHasConcurrencyConflict(true);
        setPendingAction(null);
        setIsSubmitting(false);
        return;
      }

      if (!response.ok) {
        const message = await readApiErrorMessage(
          response,
          "Unable to update registration status.",
        );
        setActionError(message);
        setIsSubmitting(false);
        return;
      }

      const payload = (await response.json()) as AdminStatusUpdateResponse;
      if (payload.data?.registration) {
        setRegistration(payload.data.registration);
        setNotesDraft(payload.data.registration.internalNotes ?? "");
        setActionSuccess(
          `Registration updated to ${REGISTRATION_STATUS_LABELS[payload.data.registration.status]}.`,
        );
      }

      setPendingAction(null);
      setIsSubmitting(false);

      // Refresh full detail (including the newly recorded audit log row)
      setReloadCounter((c) => c + 1);
    } catch {
      setActionError(
        "Network error while updating status. Please check your connection and retry.",
      );
      setIsSubmitting(false);
    }
  }

  const actionableTransitions: ReviewDecisionAction[] = registration
    ? registration.allowedNextStatuses.filter(
        (status): status is ReviewDecisionAction =>
          status === "approved" || status === "declined",
      )
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <Link
            href="/admin/registrations"
            className="text-xs font-medium tracking-[0.08em] uppercase text-ink-secondary hover:text-ink"
          >
            &larr; Back to registrations
          </Link>
          <h1 className="type-h2 mt-2 text-ink">
            {registration ? registration.referenceCode : "Registration Review"}
          </h1>
        </div>

        {registration && <StatusBadge status={registration.status} />}
      </div>

      {loading && (
        <div
          aria-busy="true"
          aria-label="Loading registration details"
          className="space-y-4 border border-hairline bg-surface p-6"
        >
          <div className="h-6 w-48 animate-pulse bg-canvas" />
          <div className="h-24 w-full animate-pulse bg-canvas" />
          <div className="h-24 w-full animate-pulse bg-canvas" />
        </div>
      )}

      {!loading && loadError && (
        <div
          role="alert"
          className="border border-error bg-error/5 px-5 py-4 text-sm text-error"
        >
          <p>{loadError}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setReloadCounter((c) => c + 1)}
              className="cursor-pointer border border-error bg-surface px-4 py-2 text-xs font-medium tracking-[0.08em] uppercase text-error hover:bg-error hover:text-white"
            >
              Retry
            </button>
            <Link
              href="/admin/registrations"
              className="border border-control-border bg-surface px-4 py-2 text-xs font-medium tracking-[0.08em] uppercase text-ink hover:border-ink"
            >
              Return to queue
            </Link>
          </div>
        </div>
      )}

      {!loading && !loadError && registration && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left column: structured record details */}
          <div className="space-y-6 lg:col-span-7">
            <section className="border border-hairline bg-surface p-5 sm:p-6">
              <p className="type-eyebrow text-ink-secondary">Applicant</p>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-ink-secondary">Full name</dt>
                  <dd className="mt-1 text-sm font-medium text-ink">
                    {registration.fullName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Business email</dt>
                  <dd className="mt-1 text-sm text-ink">{registration.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Phone</dt>
                  <dd className="mt-1 text-sm tabular-nums text-ink">
                    {registration.formattedPhone || "Not provided"}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="border border-hairline bg-surface p-5 sm:p-6">
              <p className="type-eyebrow text-ink-secondary">Organization</p>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-ink-secondary">
                    Company / Institution
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-ink">
                    {registration.organization}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Job title</dt>
                  <dd className="mt-1 text-sm text-ink">{registration.jobTitle}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Country</dt>
                  <dd className="mt-1 text-sm text-ink">{registration.country}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Industry sector</dt>
                  <dd className="mt-1 text-sm text-ink">{registration.industry}</dd>
                </div>
              </dl>
            </section>

            <section className="border border-hairline bg-surface p-5 sm:p-6">
              <p className="type-eyebrow text-ink-secondary">Registration</p>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-ink-secondary">Reference code</dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums text-ink">
                    {registration.referenceCode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Current status</dt>
                  <dd className="mt-1 text-sm text-ink">
                    {REGISTRATION_STATUS_LABELS[registration.status]}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Submitted at</dt>
                  <dd className="mt-1 text-sm tabular-nums text-ink">
                    {formatAdminTimestamp(registration.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Last reviewed at</dt>
                  <dd className="mt-1 text-sm tabular-nums text-ink">
                    {formatAdminTimestamp(registration.reviewedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">Privacy consent</dt>
                  <dd className="mt-1 text-sm text-ink">
                    {registration.privacyConsent ? "Recorded" : "Missing"} (
                    {registration.privacyPolicyVersion})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-secondary">
                    Consent recorded at
                  </dt>
                  <dd className="mt-1 text-sm tabular-nums text-ink">
                    {formatAdminTimestamp(registration.consentRecordedAt)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Right column: review decision + internal notes + audit timeline */}
          <div className="space-y-6 lg:col-span-5">
            <section
              aria-label="Review decision"
              className="border border-hairline bg-surface p-5 sm:p-6"
            >
              <p className="type-eyebrow text-ink-secondary">Admissions Decision</p>

              {actionSuccess && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-4 border border-plum bg-lavender px-4 py-3 text-sm text-plum"
                >
                  {actionSuccess}
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="mt-4 space-y-3 border border-error bg-error/5 px-4 py-3 text-sm text-error"
                >
                  <p>{actionError}</p>
                  {hasConcurrencyConflict && (
                    <button
                      type="button"
                      onClick={() => setReloadCounter((c) => c + 1)}
                      className="cursor-pointer border border-error bg-surface px-3 py-1.5 text-xs font-medium tracking-[0.08em] uppercase text-error hover:bg-error hover:text-white"
                    >
                      Reload latest record
                    </button>
                  )}
                </div>
              )}

              <div className="mt-4">
                <label
                  htmlFor={notesFieldId}
                  className="block text-xs font-medium tracking-[0.08em] uppercase text-ink"
                >
                  Internal review notes (private)
                </label>
                <p className="mt-1 text-xs text-ink-secondary">
                  Visible only to authorized forum administrators. Saved when
                  recording a status decision.
                </p>
                <textarea
                  id={notesFieldId}
                  rows={4}
                  maxLength={2000}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  readOnly={actionableTransitions.length === 0}
                  className="mt-2 w-full border border-control-border bg-surface px-3 py-2 text-sm text-ink read-only:bg-canvas focus:border-accent focus:outline-none"
                  placeholder="Optional review rationale or credential notes"
                />
                <p className="mt-1 text-right text-[11px] tabular-nums text-ink-secondary">
                  {notesDraft.length} / 2000
                </p>
              </div>

              {actionableTransitions.length > 0 ? (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-wrap gap-3">
                    {actionableTransitions.includes("approved") && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                          setActionError(null);
                          setActionSuccess(null);
                          setPendingAction("approved");
                        }}
                        className="cursor-pointer border border-plum bg-plum px-5 py-2.5 text-xs font-medium tracking-[0.1em] uppercase text-white hover:border-accent hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Approve
                      </button>
                    )}

                    {actionableTransitions.includes("declined") && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                          setActionError(null);
                          setActionSuccess(null);
                          setPendingAction("declined");
                        }}
                        className="cursor-pointer border border-error bg-surface px-5 py-2.5 text-xs font-medium tracking-[0.1em] uppercase text-error hover:bg-error hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Decline
                      </button>
                    )}
                  </div>

                  {pendingAction && (
                    <div
                      role="region"
                      aria-label="Confirm status transition"
                      className="border border-plum/50 bg-canvas p-4"
                    >
                      <p className="text-sm font-medium text-ink">
                        Confirm{" "}
                        {pendingAction === "approved" ? "approval" : "decline"}{" "}
                        for {registration.fullName} ({registration.referenceCode})?
                      </p>
                      <p className="mt-1 text-xs text-ink-secondary">
                        This action updates the registration status and appends an
                        immutable audit entry.
                      </p>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={handleConfirmTransition}
                          className="cursor-pointer border border-plum bg-plum px-4 py-2 text-xs font-medium tracking-[0.08em] uppercase text-white hover:border-accent hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSubmitting
                            ? "Updating…"
                            : pendingAction === "approved"
                              ? "Confirm approval"
                              : "Confirm decline"}
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => setPendingAction(null)}
                          className="cursor-pointer border border-control-border bg-surface px-4 py-2 text-xs font-medium tracking-[0.08em] uppercase text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-5 border-t border-hairline pt-4 text-xs text-ink-secondary">
                  No approve or decline transitions remain available for{" "}
                  <span className="font-medium text-ink">
                    {REGISTRATION_STATUS_LABELS[registration.status]}
                  </span>{" "}
                  records.
                </p>
              )}
            </section>

            <section className="border border-hairline bg-surface p-5 sm:p-6">
              <p className="type-eyebrow text-ink-secondary">Review History</p>

              {auditLogs.length === 0 ? (
                <p className="mt-4 text-sm text-ink-secondary">
                  No audit events recorded for this registration.
                </p>
              ) : (
                <ol className="mt-4 space-y-4 border-l border-hairline pl-4">
                  {auditLogs.map((entry) => (
                    <li key={entry.id} className="relative">
                      <p className="text-xs font-medium tracking-[0.06em] uppercase text-ink">
                        {entry.action.replaceAll("_", " ")}
                      </p>
                      <p className="mt-1 text-xs text-ink-secondary">
                        Actor: {entry.actorType}
                        {entry.previousStatus && entry.newStatus
                          ? ` · ${REGISTRATION_STATUS_LABELS[entry.previousStatus]} -> ${REGISTRATION_STATUS_LABELS[entry.newStatus]}`
                          : entry.newStatus
                            ? ` · ${REGISTRATION_STATUS_LABELS[entry.newStatus]}`
                            : ""}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-ink-secondary">
                        {formatAdminTimestamp(entry.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
