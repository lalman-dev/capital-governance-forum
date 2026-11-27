import {
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from "@/lib/registration/admin-client";

const BADGE_CLASSES: Record<RegistrationStatus, string> = {
  pending_review: "border-hairline-strong bg-canvas text-ink-secondary",
  approved: "border-plum bg-lavender text-plum",
  declined: "border-error/40 bg-error/5 text-error",
};

export function StatusBadge({ status }: { status: RegistrationStatus }) {
  return (
    <span
      className={`inline-flex items-center border px-2.5 py-0.5 text-[11px] font-medium tracking-[0.08em] uppercase ${BADGE_CLASSES[status]}`}
    >
      {REGISTRATION_STATUS_LABELS[status]}
    </span>
  );
}
