const REFERENCE_CODE_REGEX = /^CGF-26-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

export function normalizeReferenceCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidReferenceCodeFormat(raw: string): boolean {
  return REFERENCE_CODE_REGEX.test(normalizeReferenceCode(raw));
}
