import { randomInt } from "node:crypto";

export {
  isValidReferenceCodeFormat,
  normalizeReferenceCode,
} from "@/lib/security/reference-id-format";

// Unambiguous Base32 Crockford-derived alphabet (omits 0, O, 1, I, L)
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const REFERENCE_PREFIX = "CGF-26";
const TOKEN_LENGTH = 8;

/**
 * Generates a non-sequential, cryptographically random delegate Reference ID.
 * Example: CGF-26-8K4P9W2M (~31^8 > 8.5e11 combinations)
 */
export function generateReferenceCode(): string {
  let code = "";
  for (let i = 0; i < TOKEN_LENGTH; i += 1) {
    code += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return `${REFERENCE_PREFIX}-${code}`;
}
