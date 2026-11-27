import type { NextRequest } from "next/server";
import { handleAdminMiddleware } from "@/lib/auth/middleware";

export async function middleware(request: NextRequest) {
  return handleAdminMiddleware(request);
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
