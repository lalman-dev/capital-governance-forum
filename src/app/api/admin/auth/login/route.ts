import { handleAdminLoginPost } from "@/lib/auth/api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleAdminLoginPost(request);
}
