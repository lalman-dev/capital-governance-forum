import { getServerEnv } from "@/lib/env";

/**
 * Verifies exact URL origin equality for mutating HTTP endpoints (CSRF defense).
 * Compares `Origin` (or `Referer` origin fallback) against the configured site origin or request Host.
 */
export function verifySameOrigin(request: Request, configuredSiteUrl?: string): boolean {
  const env = getServerEnv();
  const siteUrl = configuredSiteUrl ?? env.NEXT_PUBLIC_SITE_URL;
  const expectedOrigins = new Set<string>();

  let parsedSiteUrl: URL;
  try {
    parsedSiteUrl = new URL(siteUrl);
    expectedOrigins.add(parsedSiteUrl.origin);
  } catch {
    return false;
  }

  // Only allow matching the Host header in non-production or when using default localhost config
  const allowHostFallback =
    env.NODE_ENV !== "production" || parsedSiteUrl.hostname === "localhost";
  const hostHeader = request.headers.get("host");
  if (allowHostFallback && hostHeader) {
    const protocol = parsedSiteUrl.protocol === "https:" ? "https" : "http";
    try {
      expectedOrigins.add(new URL(`${protocol}://${hostHeader}`).origin);
    } catch {
      return false;
    }
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      return expectedOrigins.has(new URL(originHeader).origin);
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      return expectedOrigins.has(new URL(refererHeader).origin);
    } catch {
      return false;
    }
  }

  return false;
}
