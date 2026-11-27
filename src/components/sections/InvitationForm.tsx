"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { EditorialButton } from "@/components/ui/EditorialButton";
import {
  PHONE_COUNTRY_CODES,
  REGISTRATION_COUNTRIES,
  REGISTRATION_INDUSTRIES,
} from "@/content/registration";
import { registrationSubmissionSchema } from "@/lib/registration/validation";

interface FormFields {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  organization: string;
  phoneCountryCode: string;
  phone: string;
  country: string;
  industry: string;
  privacyConsent: boolean;
  website: string;
}

type FieldKey = keyof FormFields;

const INITIAL_FIELDS: FormFields = {
  firstName: "",
  lastName: "",
  email: "",
  jobTitle: "",
  organization: "",
  phoneCountryCode: "+971",
  phone: "",
  country: "",
  industry: "",
  privacyConsent: false,
  website: "",
};

const VALIDATION_FIELD_ORDER: Array<{ key: FieldKey; elementId: string }> = [
  { key: "firstName", elementId: "reg-first-name" },
  { key: "lastName", elementId: "reg-last-name" },
  { key: "email", elementId: "reg-email" },
  { key: "jobTitle", elementId: "reg-job-title" },
  { key: "organization", elementId: "reg-organization" },
  { key: "phoneCountryCode", elementId: "reg-phone-code" },
  { key: "phone", elementId: "reg-phone" },
  { key: "country", elementId: "reg-country" },
  { key: "industry", elementId: "reg-industry" },
  { key: "privacyConsent", elementId: "reg-consent" },
];

function getControlClass({
  hasError,
  paddingClass = "px-3.5",
  extra = "",
}: {
  hasError: boolean;
  paddingClass?: string;
  extra?: string;
}): string {
  const borderClass = hasError
    ? "border-error focus-visible:border-error"
    : "border-control-border focus-visible:border-accent";

  return `block w-full min-h-[44px] border bg-surface py-2.5 text-sm text-ink placeholder:text-ink-secondary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${paddingClass} ${borderClass} ${extra}`.trim();
}

function getFieldError(nextFields: FormFields, key: FieldKey): string | undefined {
  const parsed = registrationSubmissionSchema.safeParse({
    ...nextFields,
    privacyConsent: nextFields.privacyConsent ? true : undefined,
  });

  if (parsed.success) return undefined;
  const match = parsed.error.issues.find((issue) => String(issue.path[0]) === key);
  return match?.message;
}

interface RegistrationApiResponse {
  success?: boolean;
  reference?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
}

interface SubmissionSuccess {
  reference: string;
  message: string;
}

interface SubmissionError {
  message: string;
  canRefreshSession?: boolean;
}

type TokenStatus = "loading" | "ready" | "error";

const TOKEN_REFRESH_THRESHOLD_MS = 105 * 60 * 1000; // Refresh proactively before 2h server TTL

export function InvitationForm({
  consentText,
  submitLabel,
}: {
  consentText: string;
  submitLabel: string;
}) {
  const [fields, setFields] = useState<FormFields>(INITIAL_FIELDS);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formToken, setFormToken] = useState<string | null>(null);
  const [tokenIssuedAtMs, setTokenIssuedAtMs] = useState<number | null>(null);
  const [tokenStatus, setTokenStatus] = useState<TokenStatus>("loading");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmissionError | null>(null);
  const [submittedResult, setSubmittedResult] = useState<SubmissionSuccess | null>(null);

  const isSubmittingRef = useRef(false);
  const tokenAbortRef = useRef<AbortController | null>(null);
  const confirmationRef = useRef<HTMLDivElement | null>(null);

  const fetchFormToken = useCallback(async () => {
    tokenAbortRef.current?.abort();
    const controller = new AbortController();
    tokenAbortRef.current = controller;

    setTokenStatus("loading");
    try {
      const response = await fetch("/api/registrations/token", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error("Token fetch failed");
      }

      const data = (await response.json()) as { token?: unknown };
      if (typeof data.token !== "string" || data.token.trim().length === 0) {
        throw new Error("Invalid token payload");
      }

      if (!controller.signal.aborted) {
        setFormToken(data.token);
        setTokenIssuedAtMs(Date.now());
        setTokenStatus("ready");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (!controller.signal.aborted) {
        setFormToken(null);
        setTokenIssuedAtMs(null);
        setTokenStatus("error");
      }
    }
  }, []);

  useEffect(() => {
    void fetchFormToken();
    return () => {
      tokenAbortRef.current?.abort();
    };
  }, [fetchFormToken]);

  useEffect(() => {
    const checkExpiry = () => {
      if (
        tokenStatus === "ready" &&
        tokenIssuedAtMs !== null &&
        Date.now() - tokenIssuedAtMs >= TOKEN_REFRESH_THRESHOLD_MS
      ) {
        void fetchFormToken();
      }
    };

    const intervalId = window.setInterval(checkExpiry, 5 * 60 * 1000);
    window.addEventListener("focus", checkExpiry);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", checkExpiry);
    };
  }, [fetchFormToken, tokenIssuedAtMs, tokenStatus]);

  const updateField = <K extends FieldKey>(key: K, value: FormFields[K]) => {
    const nextFields: FormFields = { ...fields, [key]: value };
    setFields(nextFields);
    if (submitError) {
      setSubmitError(null);
    }

    if (fieldErrors[key] || (key === "phoneCountryCode" && fieldErrors.phone)) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        const updatedErr = getFieldError(nextFields, key);
        if (updatedErr) {
          next[key] = updatedErr;
        } else {
          delete next[key];
        }
        if (key === "phoneCountryCode") {
          const phoneErr = getFieldError(nextFields, "phone");
          if (phoneErr) next.phone = phoneErr;
          else delete next.phone;
        }
        return next;
      });
    }
  };

  const focusFirstInvalidField = (errors: Record<string, string>) => {
    const firstInvalid = VALIDATION_FIELD_ORDER.find((entry) => Boolean(errors[entry.key]));
    if (firstInvalid) {
      requestAnimationFrame(() => {
        const el = document.getElementById(firstInvalid.elementId);
        if (el) {
          el.focus();
          el.scrollIntoView?.({ block: "nearest" });
        }
      });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmittingRef.current) {
      return;
    }

    setSubmitError(null);

    const parsed = registrationSubmissionSchema.safeParse({
      ...fields,
      privacyConsent: fields.privacyConsent ? true : undefined,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      focusFirstInvalidField(nextErrors);
      return;
    }

    setFieldErrors({});

    if (tokenStatus === "loading") {
      setSubmitError({
        message: "Preparing your registration session. Please wait a moment and try again.",
      });
      return;
    }

    if (!formToken || tokenStatus === "error") {
      setSubmitError({
        message: "We could not verify your form session. Please refresh the session below before submitting.",
        canRefreshSession: true,
      });
      return;
    }

    if (tokenIssuedAtMs !== null && Date.now() - tokenIssuedAtMs >= TOKEN_REFRESH_THRESHOLD_MS) {
      void fetchFormToken();
      setSubmitError({
        message: "Your form session expired and has been refreshed. Please wait a few seconds and submit again.",
      });
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const trimmedPhone = parsed.data.phone;
      const response = await fetch("/api/registrations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          email: parsed.data.email,
          jobTitle: parsed.data.jobTitle,
          organization: parsed.data.organization,
          ...(trimmedPhone
            ? {
                phoneCountryCode: parsed.data.phoneCountryCode,
                phone: trimmedPhone,
              }
            : {}),
          country: parsed.data.country,
          industry: parsed.data.industry,
          privacyConsent: true,
          website: fields.website,
          formToken,
        }),
      });

      let body: RegistrationApiResponse | null = null;
      try {
        body = (await response.json()) as RegistrationApiResponse;
      } catch {
        body = null;
      }

      if (
        response.status === 201 &&
        body?.success === true &&
        typeof body.reference === "string" &&
        body.reference.trim().length > 0
      ) {
        setFormToken(null);
        setTokenIssuedAtMs(null);
        setSubmittedResult({
          reference: body.reference,
          message:
            typeof body.message === "string" && body.message.trim().length > 0
              ? body.message
              : "Your registration has been received.",
        });
        requestAnimationFrame(() => {
          confirmationRef.current?.focus();
        });
        return;
      }

      if (response.status === 400) {
        const serverFieldErrors = body?.fieldErrors;
        if (serverFieldErrors && Object.keys(serverFieldErrors).length > 0) {
          const { formToken: formTokenErr, ...visibleFieldErrors } = serverFieldErrors;
          if (Object.keys(visibleFieldErrors).length > 0) {
            setFieldErrors(visibleFieldErrors);
            focusFirstInvalidField(visibleFieldErrors);
            return;
          }
          if (formTokenErr) {
            void fetchFormToken();
            setSubmitError({
              message:
                "Your form session needed a refresh. Please wait a few seconds and try again.",
            });
            return;
          }
        }

        void fetchFormToken();
        setSubmitError({
          message:
            "Your form session was invalid or submitted too quickly. A fresh session has been prepared—please wait a few seconds and submit again.",
        });
        return;
      }

      if (response.status === 403) {
        setSubmitError({
          message:
            "We could not verify the security origin of this request. Please reload the page and try again.",
        });
        return;
      }

      if (response.status === 409) {
        const duplicateMessage =
          "A registration request with this business email address has already been submitted.";
        setFieldErrors({ email: duplicateMessage });
        focusFirstInvalidField({ email: duplicateMessage });
        setSubmitError({
          message: duplicateMessage,
        });
        return;
      }

      if (response.status === 429) {
        const retryHeader = Number(response.headers.get("retry-after"));
        const waitHint =
          Number.isFinite(retryHeader) && retryHeader >= 60
            ? `approximately ${Math.ceil(retryHeader / 60)} minute${Math.ceil(retryHeader / 60) === 1 ? "" : "s"}`
            : "a few minutes";
        setSubmitError({
          message: `Too many submission attempts have been received. Please wait ${waitHint} before trying again.`,
        });
        return;
      }

      setSubmitError({
        message:
          "We could not record your registration due to a temporary server issue. Your entries have been preserved—please try again shortly.",
      });
    } catch {
      setSubmitError({
        message:
          "Unable to reach the server. Please check your internet connection and try again.",
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const errorCount = Object.keys(fieldErrors).length;
  const phoneError = fieldErrors.phone || fieldErrors.phoneCountryCode;

  if (submittedResult) {
    return (
      <div
        ref={confirmationRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="space-y-5 focus:outline-none"
      >
        <div className="border-b border-hairline pb-4">
          <p className="type-eyebrow text-accent">Invitation request submitted</p>
          <h3 className="mt-2 text-lg font-medium text-ink">{submittedResult.message}</h3>
        </div>

        <div className="border border-hairline bg-canvas px-4 py-3.5">
          <p className="type-eyebrow text-ink-secondary">Registration reference</p>
          <p className="mt-1.5 font-mono text-base font-medium tracking-wider text-ink select-all">
            {submittedResult.reference}
          </p>
        </div>

        <p className="text-xs leading-relaxed text-ink-secondary">
          Please keep this reference code for your records. The Capital Governance Forum UAE team
          will review your request and follow up directly.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-busy={isSubmitting} className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-3.5 text-xs text-ink-secondary">
        <p>
          <span aria-hidden="true" className="text-accent">
            *
          </span>{" "}
          Indicates required fields
        </p>
        <p>Invitation-only · Subject to review</p>
      </div>

      {errorCount > 0 && !submitError && (
        <div
          role="alert"
          className="border-l-2 border-error bg-error/5 px-4 py-3 text-xs leading-relaxed text-ink"
        >
          <p className="font-medium text-error">
            Please review {errorCount} {errorCount === 1 ? "field" : "fields"} below before
            continuing.
          </p>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="border-l-2 border-error bg-error/5 px-4 py-3 text-xs leading-relaxed text-ink"
        >
          <p className="font-medium text-error">{submitError.message}</p>
          {submitError.canRefreshSession && (
            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                void fetchFormToken();
              }}
              className="mt-2 inline-block font-medium text-ink underline underline-offset-4 hover:text-accent cursor-pointer"
            >
              Refresh form session
            </button>
          )}
        </div>
      )}

      {/* Honeypot trap */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="reg-website">Website</label>
        <input
          id="reg-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={fields.website}
          onChange={(e) => setFields((p) => ({ ...p, website: e.target.value }))}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="reg-first-name" className="block type-eyebrow text-ink">
            First name{" "}
            <span aria-hidden="true" className="text-accent">
              *
            </span>
          </label>
          <input
            id="reg-first-name"
            name="firstName"
            type="text"
            autoComplete="given-name"
            placeholder="First name"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.firstName)}
            aria-describedby={fieldErrors.firstName ? "err-firstName" : undefined}
            value={fields.firstName}
            onChange={(e) => updateField("firstName", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.firstName),
              extra: "mt-1.5",
            })}
          />
          {fieldErrors.firstName && (
            <p id="err-firstName" className="mt-1.5 text-xs text-error">
              {fieldErrors.firstName}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="reg-last-name" className="block type-eyebrow text-ink">
            Last name{" "}
            <span aria-hidden="true" className="text-accent">
              *
            </span>
          </label>
          <input
            id="reg-last-name"
            name="lastName"
            type="text"
            autoComplete="family-name"
            placeholder="Last name"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.lastName)}
            aria-describedby={fieldErrors.lastName ? "err-lastName" : undefined}
            value={fields.lastName}
            onChange={(e) => updateField("lastName", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.lastName),
              extra: "mt-1.5",
            })}
          />
          {fieldErrors.lastName && (
            <p id="err-lastName" className="mt-1.5 text-xs text-error">
              {fieldErrors.lastName}
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="reg-email" className="block type-eyebrow text-ink">
          Business email{" "}
          <span aria-hidden="true" className="text-accent">
            *
          </span>
        </label>
        <input
          id="reg-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@company.com"
          required
          aria-required="true"
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "err-email" : undefined}
          value={fields.email}
          onChange={(e) => updateField("email", e.target.value)}
          className={getControlClass({
            hasError: Boolean(fieldErrors.email),
            extra: "mt-1.5",
          })}
        />
        {fieldErrors.email && (
          <p id="err-email" className="mt-1.5 text-xs text-error">
            {fieldErrors.email}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="reg-job-title" className="block type-eyebrow text-ink">
            Job title{" "}
            <span aria-hidden="true" className="text-accent">
              *
            </span>
          </label>
          <input
            id="reg-job-title"
            name="jobTitle"
            type="text"
            autoComplete="organization-title"
            placeholder="e.g. CFO, Director"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.jobTitle)}
            aria-describedby={fieldErrors.jobTitle ? "err-jobTitle" : undefined}
            value={fields.jobTitle}
            onChange={(e) => updateField("jobTitle", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.jobTitle),
              extra: "mt-1.5",
            })}
          />
          {fieldErrors.jobTitle && (
            <p id="err-jobTitle" className="mt-1.5 text-xs text-error">
              {fieldErrors.jobTitle}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="reg-organization" className="block type-eyebrow text-ink">
            Company / Organization{" "}
            <span aria-hidden="true" className="text-accent">
              *
            </span>
          </label>
          <input
            id="reg-organization"
            name="organization"
            type="text"
            autoComplete="organization"
            placeholder="Organization"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.organization)}
            aria-describedby={fieldErrors.organization ? "err-organization" : undefined}
            value={fields.organization}
            onChange={(e) => updateField("organization", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.organization),
              extra: "mt-1.5",
            })}
          />
          {fieldErrors.organization && (
            <p id="err-organization" className="mt-1.5 text-xs text-error">
              {fieldErrors.organization}
            </p>
          )}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor="reg-phone" className="block type-eyebrow text-ink">
            Phone number
          </label>
          <span className="text-xs text-ink-secondary">Optional</span>
        </div>
        <div className="mt-1.5 grid grid-cols-12 gap-2.5 sm:gap-3">
          <select
            id="reg-phone-code"
            aria-label="Phone country code"
            name="phoneCountryCode"
            aria-invalid={Boolean(fieldErrors.phoneCountryCode)}
            aria-describedby={phoneError ? "err-phone" : undefined}
            value={fields.phoneCountryCode}
            onChange={(e) => updateField("phoneCountryCode", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.phoneCountryCode),
              paddingClass: "pl-2.5 pr-7",
              extra: "col-span-5 sm:col-span-4",
            })}
          >
            {PHONE_COUNTRY_CODES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>

          <input
            id="reg-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="50 123 4567"
            aria-invalid={Boolean(fieldErrors.phone)}
            aria-describedby={phoneError ? "err-phone" : undefined}
            value={fields.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.phone),
              extra: "col-span-7 sm:col-span-8",
            })}
          />
        </div>
        {phoneError && (
          <p id="err-phone" className="mt-1.5 text-xs text-error">
            {phoneError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="reg-country" className="block type-eyebrow text-ink">
            Country{" "}
            <span aria-hidden="true" className="text-accent">
              *
            </span>
          </label>
          <select
            id="reg-country"
            name="country"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.country)}
            aria-describedby={fieldErrors.country ? "err-country" : undefined}
            value={fields.country}
            onChange={(e) => updateField("country", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.country),
              paddingClass: "pl-3.5 pr-8",
              extra: "mt-1.5",
            })}
          >
            <option value="">Select country</option>
            {REGISTRATION_COUNTRIES.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>
          {fieldErrors.country && (
            <p id="err-country" className="mt-1.5 text-xs text-error">
              {fieldErrors.country}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="reg-industry" className="block type-eyebrow text-ink">
            Industry{" "}
            <span aria-hidden="true" className="text-accent">
              *
            </span>
          </label>
          <select
            id="reg-industry"
            name="industry"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.industry)}
            aria-describedby={fieldErrors.industry ? "err-industry" : undefined}
            value={fields.industry}
            onChange={(e) => updateField("industry", e.target.value)}
            className={getControlClass({
              hasError: Boolean(fieldErrors.industry),
              paddingClass: "pl-3.5 pr-8",
              extra: "mt-1.5",
            })}
          >
            <option value="">Select industry</option>
            {REGISTRATION_INDUSTRIES.map((industry) => (
              <option key={industry} value={industry}>
                {industry}
              </option>
            ))}
          </select>
          {fieldErrors.industry && (
            <p id="err-industry" className="mt-1.5 text-xs text-error">
              {fieldErrors.industry}
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-hairline pt-4">
        <div className="flex items-start gap-3">
          <input
            id="reg-consent"
            name="privacyConsent"
            type="checkbox"
            required
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.privacyConsent)}
            aria-describedby={fieldErrors.privacyConsent ? "err-consent" : undefined}
            checked={fields.privacyConsent}
            onChange={(e) => updateField("privacyConsent", e.target.checked)}
            className={`mt-0.5 h-5 w-5 shrink-0 border bg-surface accent-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              fieldErrors.privacyConsent ? "border-error" : "border-control-border"
            }`}
          />
          <label
            htmlFor="reg-consent"
            className="text-xs leading-relaxed text-ink-secondary cursor-pointer"
          >
            {consentText}
          </label>
        </div>

        <p className="mt-2 pl-8 text-xs text-ink-secondary">
          <Link href="/privacy" className="text-ink underline underline-offset-4 hover:text-accent">
            Privacy Notice
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="text-ink underline underline-offset-4 hover:text-accent">
            Terms
          </Link>
        </p>

        {fieldErrors.privacyConsent && (
          <p id="err-consent" className="mt-2 pl-8 text-xs text-error">
            {fieldErrors.privacyConsent}
          </p>
        )}
      </div>

      <EditorialButton
        type="submit"
        variant="primary"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className={`w-full ${isSubmitting ? "opacity-70 cursor-not-allowed" : ""}`}
      >
        {isSubmitting ? "Submitting request..." : `${submitLabel} →`}
      </EditorialButton>
    </form>
  );
}
