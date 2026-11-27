import { z } from "zod";
import {
  PHONE_COUNTRY_CODES,
  REGISTRATION_COUNTRIES,
  REGISTRATION_INDUSTRIES,
} from "@/content/registration";
import {
  isValidReferenceCodeFormat,
  normalizeReferenceCode,
} from "@/lib/security/reference-id-format";

export function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

export function normalizeEmail(email: string): string {
  return stripControlChars(email).toLowerCase();
}

/**
 * Derives a clean display full name from stored `firstName` and `lastName` fields.
 * Used consistently across admin views, CSV exports, and transactional emails.
 */
export function formatDelegateFullName(firstName: string, lastName: string): string {
  return [stripControlChars(firstName), stripControlChars(lastName)].filter(Boolean).join(" ");
}

/**
 * Derives a formatted phone string from optional country dial code and national number.
 */
export function formatDelegatePhone(
  phoneCountryCode?: string | null,
  phone?: string | null,
): string {
  const cleanPhone = phone ? stripControlChars(phone) : "";
  if (!cleanPhone) return "";
  const cleanCode = phoneCountryCode ? stripControlChars(phoneCountryCode) : "";
  return cleanCode ? `${cleanCode} ${cleanPhone}` : cleanPhone;
}

const cleanRequiredText = (maxLen: number, fieldLabel: string) =>
  z
    .string()
    .transform(stripControlChars)
    .pipe(
      z
        .string()
        .min(1, `${fieldLabel} is required`)
        .max(maxLen, `${fieldLabel} must be at most ${maxLen} characters`),
    );

const cleanOptionalText = (maxLen: number, fieldLabel: string) =>
  z
    .string()
    .transform(stripControlChars)
    .pipe(z.string().max(maxLen, `${fieldLabel} must be at most ${maxLen} characters`))
    .optional()
    .transform((val) => (val === "" ? undefined : val));

export const registrationSubmissionSchema = z.object({
  firstName: cleanRequiredText(80, "First name"),
  lastName: cleanRequiredText(80, "Last name"),
  email: z
    .string()
    .transform(stripControlChars)
    .pipe(z.email("Please enter a valid business email address").max(254)),
  jobTitle: cleanRequiredText(160, "Job title"),
  organization: cleanRequiredText(180, "Company / Organization"),
  phoneCountryCode: cleanOptionalText(12, "Phone country code"),
  phone: cleanOptionalText(40, "Phone number"),
  country: z.enum(REGISTRATION_COUNTRIES, {
    error: "Please select a country",
  }),
  industry: z.enum(REGISTRATION_INDUSTRIES, {
    error: "Please select an industry",
  }),
  privacyConsent: z.literal(true, {
    error: "Consent to be contacted and have your details processed is required",
  }),
  // Anti-bot fields (hidden honeypot `website` + HMAC signed timing token)
  website: z.string().max(200).optional().default(""),
  formToken: z.string().min(1).max(256).optional(),
});

export type RegistrationSubmissionInput = z.infer<typeof registrationSubmissionSchema>;

const ALLOWED_DIAL_CODE_SET = new Set<string>(PHONE_COUNTRY_CODES.map((entry) => entry.code));
const PHONE_ALLOWED_CHARS_REGEX = /^[+\d][\d\s().-]{4,39}$/;

export function isValidPhoneCountryCode(value: string): boolean {
  return ALLOWED_DIAL_CODE_SET.has(value) || /^\+\d{1,4}$/.test(value);
}

export function isValidOptionalPhoneNumber(value: string): boolean {
  if (!PHONE_ALLOWED_CHARS_REGEX.test(value)) {
    return false;
  }
  const digitCount = value.replace(/\D/g, "").length;
  return digitCount >= 6 && digitCount <= 20;
}

/**
 * Strict server-side submission schema:
 * - Rejects unexpected/client-supplied internal properties via `.strict()`
 * - Requires a signed `formToken` on server submissions
 * - Enforces phone formatting and dial-code validity when a phone number is provided
 * - Keeps compatibility with `registrationSubmissionSchema` used on the frontend
 */
export const serverRegistrationSubmissionSchema = registrationSubmissionSchema
  .extend({
    phoneCountryCode: cleanOptionalText(12, "Phone country code").refine(
      (val) => val === undefined || isValidPhoneCountryCode(val),
      { message: "Please select a valid phone country code" },
    ),
    phone: cleanOptionalText(40, "Phone number").refine(
      (val) => val === undefined || isValidOptionalPhoneNumber(val),
      { message: "Please enter a valid phone number" },
    ),
    formToken: z
      .string({ error: "Form session token is required" })
      .min(1, "Form session token is required")
      .max(256, "Form session token is invalid"),
  })
  .strict();

export type ServerRegistrationSubmissionInput = z.infer<typeof serverRegistrationSubmissionSchema>;

export interface NormalizedRegistrationInput {
  firstName: string;
  lastName: string;
  email: string;
  emailNormalized: string;
  phoneCountryCode: string | null;
  phone: string | null;
  organization: string;
  jobTitle: string;
  country: (typeof REGISTRATION_COUNTRIES)[number];
  industry: (typeof REGISTRATION_INDUSTRIES)[number];
  privacyConsent: true;
}

/**
 * Produces normalized values matching `registrations` table columns and CHECK constraints.
 * Clears `phoneCountryCode` when `phone` is omitted so orphan dial codes are not stored.
 */
export function normalizeRegistrationInput(
  input: ServerRegistrationSubmissionInput,
): NormalizedRegistrationInput {
  const cleanEmail = stripControlChars(input.email);
  const normalizedPhone = input.phone ?? null;

  return {
    firstName: input.firstName,
    lastName: input.lastName,
    email: cleanEmail,
    emailNormalized: normalizeEmail(cleanEmail),
    phoneCountryCode: normalizedPhone ? (input.phoneCountryCode ?? null) : null,
    phone: normalizedPhone,
    organization: input.organization,
    jobTitle: input.jobTitle,
    country: input.country,
    industry: input.industry,
    privacyConsent: true,
  };
}

export const registrationStatusLookupSchema = z.object({
  referenceCode: z
    .string()
    .transform(normalizeReferenceCode)
    .refine(isValidReferenceCodeFormat, {
      message: "Invalid reference code format",
    }),
  email: z
    .string()
    .transform(normalizeEmail)
    .pipe(z.email("Please enter a valid email address").max(254)),
});

export type RegistrationStatusLookupInput = z.infer<typeof registrationStatusLookupSchema>;
