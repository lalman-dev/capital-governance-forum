import { handleScheduledEmailDispatchPost } from "@/lib/email/dispatch-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleScheduledEmailDispatchPost(request);
}
