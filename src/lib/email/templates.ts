import { z } from "zod";
import { eventContent } from "@/content/event";
import {
  formatDelegateFullName,
  stripControlChars,
} from "@/lib/registration/validation";

export const EMAIL_TEMPLATE_KEYS = [
  "registration_received",
  "seat_confirmed",
] as const;

export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];

export interface RenderedEmailTemplate {
  templateKey: EmailTemplateKey;
  subject: string;
  text: string;
  html: string;
}

const cleanTemplateField = (maxLen: number, label: string) =>
  z
    .string({ error: `${label} is required` })
    .transform(stripControlChars)
    .pipe(
      z
        .string()
        .min(1, `${label} is required`)
        .max(maxLen, `${label} must be at most ${maxLen} characters`),
    );

const optionalOrganizationField = z
  .string()
  .transform(stripControlChars)
  .pipe(z.string().max(180))
  .optional()
  .transform((val) => (val === "" ? undefined : val));

export const registrationEmailTemplateInputSchema = z
  .object({
    firstName: cleanTemplateField(80, "First name"),
    lastName: cleanTemplateField(80, "Last name"),
    referenceCode: cleanTemplateField(24, "Reference code"),
    organization: optionalOrganizationField,
  })
  .strict();

export type RegistrationEmailTemplateInput = z.input<
  typeof registrationEmailTemplateInputSchema
>;

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("/", "&#x2F;");
}

export function buildRegistrationReceivedIdempotencyKey(
  registrationId: string,
): string {
  return `registration_received:${stripControlChars(registrationId)}`;
}

export function buildSeatConfirmedIdempotencyKey(
  registrationId: string,
  auditLogId?: string | null,
): string {
  const cleanRegId = stripControlChars(registrationId);
  const cleanAuditId = auditLogId ? stripControlChars(auditLogId) : "";
  return cleanAuditId
    ? `seat_confirmed:${cleanRegId}:${cleanAuditId}`
    : `seat_confirmed:${cleanRegId}`;
}

function renderEmailShell(params: {
  eyebrow: string;
  heading: string;
  bodyHtml: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(params.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#faf9f6;color:#171717;font-family:Inter,Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#faf9f6;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #dcdad4;">
            <tr>
              <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #dcdad4;">
                <p style="margin:0;font-size:11px;line-height:1.4;letter-spacing:0.14em;text-transform:uppercase;color:#666766;">
                  ${escapeHtml(params.eyebrow)}
                </p>
                <h1 style="margin:10px 0 0 0;font-size:24px;line-height:1.25;font-weight:400;letter-spacing:-0.02em;color:#170430;">
                  ${escapeHtml(params.heading)}
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;font-size:15px;line-height:1.65;color:#171717;">
                ${params.bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;border-top:1px solid #dcdad4;background-color:#faf9f6;font-size:12px;line-height:1.5;color:#666766;">
                <p style="margin:0;">${escapeHtml(eventContent.footerSummaryLine)}</p>
                <p style="margin:4px 0 0 0;">Hosted by IFS Copperleaf · An initiative by ${escapeHtml(eventContent.initiativeOrgName)}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export const REGISTRATION_RECEIVED_SUBJECT =
  "Registration Received — Capital Governance Forum UAE";

export const SEAT_CONFIRMED_SUBJECT =
  "Your Seat Is Confirmed — Capital Governance Forum UAE";

/**
 * Renders the transactional acknowledgment email sent after public submission.
 * Explicitly communicates that registration receipt is not seat confirmation.
 */
export function renderRegistrationReceivedEmail(
  rawInput: RegistrationEmailTemplateInput,
): RenderedEmailTemplate {
  const input = registrationEmailTemplateInputSchema.parse(rawInput);
  const fullName = formatDelegateFullName(input.firstName, input.lastName);
  const safeName = escapeHtml(fullName);
  const safeReference = escapeHtml(input.referenceCode);
  const safeOrganization = input.organization ? escapeHtml(input.organization) : null;

  const textLines = [
    `Dear ${fullName},`,
    "",
    "Thank you for your interest in Capital Governance Forum UAE.",
    "",
    "We have successfully received your registration request.",
    `Reference code: ${input.referenceCode}`,
    ...(input.organization ? [`Organization: ${input.organization}`] : []),
    "",
    "Important notice: Receiving your registration does not guarantee or confirm a seat at the forum.",
    "This is an in-person, invitation-only forum. Our team will review your registration and contact you by email once your participation is confirmed.",
    "",
    `Event: Capital Governance Forum UAE`,
    `Location: ${eventContent.locationDisplay}`,
    `Date: ${eventContent.dateDisplay}`,
    "",
    "Hosted by IFS Copperleaf",
    `An initiative by ${eventContent.initiativeOrgName}`,
  ];

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Dear ${safeName},</p>
    <p style="margin:0 0 16px 0;">
      Thank you for your interest in <strong>Capital Governance Forum UAE</strong>.
      We are writing to confirm that your registration request has been successfully received.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background-color:#faf9f6;border:1px solid #dcdad4;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#666766;">Reference Code</p>
          <p style="margin:6px 0 0 0;font-size:16px;font-weight:600;color:#170430;">${safeReference}</p>
          ${
            safeOrganization
              ? `<p style="margin:8px 0 0 0;font-size:13px;color:#666766;">Organization: ${safeOrganization}</p>`
              : ""
          }
        </td>
      </tr>
    </table>
    <p style="margin:0 0 16px 0;">
      <strong>Please note:</strong> Submission of this registration does not guarantee or confirm a seat.
      Capital Governance Forum UAE is an in-person, invitation-only gathering.
    </p>
    <p style="margin:0;">
      Our organizing team will review your registration and contact you by email once your participation is confirmed.
    </p>
  `;

  return {
    templateKey: "registration_received",
    subject: REGISTRATION_RECEIVED_SUBJECT,
    text: textLines.join("\n"),
    html: renderEmailShell({
      eyebrow: "Registration Acknowledgment",
      heading: "Registration Received",
      bodyHtml,
    }),
  };
}

/**
 * Renders the seat-confirmation email triggered after administrator approval.
 * Restricts event facts strictly to verified forum details (no unconfirmed venue).
 */
export function renderSeatConfirmedEmail(
  rawInput: RegistrationEmailTemplateInput,
): RenderedEmailTemplate {
  const input = registrationEmailTemplateInputSchema.parse(rawInput);
  const fullName = formatDelegateFullName(input.firstName, input.lastName);
  const safeName = escapeHtml(fullName);
  const safeReference = escapeHtml(input.referenceCode);
  const safeOrganization = input.organization ? escapeHtml(input.organization) : null;

  const eventTime = "10:00 AM – 1:00 PM GST";

  const textLines = [
    `Dear ${fullName},`,
    "",
    "We are pleased to confirm your seat for Capital Governance Forum UAE.",
    `Reference code: ${input.referenceCode}`,
    ...(input.organization ? [`Organization: ${input.organization}`] : []),
    "",
    "Confirmed Event Details:",
    "- Event: Capital Governance Forum UAE",
    `- Date: ${eventContent.dateDisplay}`,
    `- Time: ${eventTime}`,
    `- Location: ${eventContent.locationDisplay}`,
    `- Format: ${eventContent.formatDisplay}`,
    "- Hosted by IFS Copperleaf",
    `- Initiative by ${eventContent.initiativeOrgName}`,
    "",
    "Final venue details will be shared with confirmed delegates prior to the forum.",
    "Please retain your reference code for check-in correspondence.",
  ];

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">Dear ${safeName},</p>
    <p style="margin:0 0 16px 0;">
      We are pleased to confirm your seat for <strong>Capital Governance Forum UAE</strong>.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background-color:#faf9f6;border:1px solid #dcdad4;">
      <tr>
        <td style="padding:18px 20px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#666766;">Reference Code</p>
          <p style="margin:6px 0 14px 0;font-size:16px;font-weight:600;color:#170430;">${safeReference}</p>
          ${
            safeOrganization
              ? `<p style="margin:0 0 14px 0;font-size:13px;color:#666766;">Organization: ${safeOrganization}</p>`
              : ""
          }
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #dcdad4;padding-top:12px;font-size:14px;line-height:1.6;color:#171717;">
            <tr><td style="padding:3px 0;"><strong>Event:</strong> Capital Governance Forum UAE</td></tr>
            <tr><td style="padding:3px 0;"><strong>Date:</strong> ${escapeHtml(eventContent.dateDisplay)}</td></tr>
            <tr><td style="padding:3px 0;"><strong>Time:</strong> ${escapeHtml(eventTime)}</td></tr>
            <tr><td style="padding:3px 0;"><strong>Location:</strong> ${escapeHtml(eventContent.locationDisplay)}</td></tr>
            <tr><td style="padding:3px 0;"><strong>Format:</strong> ${escapeHtml(eventContent.formatDisplay)}</td></tr>
            <tr><td style="padding:3px 0;"><strong>Hosted by:</strong> IFS Copperleaf</td></tr>
            <tr><td style="padding:3px 0;"><strong>Initiative by:</strong> ${escapeHtml(eventContent.initiativeOrgName)}</td></tr>
          </table>
        </td>
      </tr>
    </table>
    <p style="margin:0;">
      Final venue details will be communicated to confirmed delegates prior to the forum.
      Please retain your reference code for check-in correspondence.
    </p>
  `;

  return {
    templateKey: "seat_confirmed",
    subject: SEAT_CONFIRMED_SUBJECT,
    text: textLines.join("\n"),
    html: renderEmailShell({
      eyebrow: "Invitation Confirmed",
      heading: "Your Seat Is Confirmed",
      bodyHtml,
    }),
  };
}
