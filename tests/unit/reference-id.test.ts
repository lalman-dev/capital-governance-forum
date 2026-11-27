import { describe, expect, it } from "vitest";
import {
  generateReferenceCode,
  isValidReferenceCodeFormat,
  normalizeReferenceCode,
} from "@/lib/security/reference-id";

describe("CSPRNG Reference ID generation", () => {
  it("generates codes matching CGF-26-XXXXXXXX without ambiguous characters", () => {
    const generated = new Set<string>();
    for (let i = 0; i < 5000; i += 1) {
      const code = generateReferenceCode();
      expect(isValidReferenceCodeFormat(code)).toBe(true);
      expect(code).not.toMatch(/[0O1IL]/);
      generated.add(code);
    }
    expect(generated.size).toBe(5000);
  });

  it("normalizes whitespace and case while rejecting malformed codes", () => {
    expect(normalizeReferenceCode("  cgf-26-8k4p9w2m  ")).toBe("CGF-26-8K4P9W2M");
    expect(isValidReferenceCodeFormat("  cgf-26-8k4p9w2m  ")).toBe(true);
    expect(isValidReferenceCodeFormat("CGF-26-00000000")).toBe(false);
    expect(isValidReferenceCodeFormat("CGF-26-SHORT")).toBe(false);
    expect(isValidReferenceCodeFormat("CGF-25-8K4P9W2M")).toBe(false);
  });
});
