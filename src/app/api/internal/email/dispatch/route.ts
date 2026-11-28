import {
  handleScheduledEmailDispatchGet,
  handleScheduledEmailDispatchPost,
} from "@/lib/email/dispatch-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleScheduledEmailDispatchGet(request);
}

export async function POST(request: Request) {
  return handleScheduledEmailDispatchPost(request);
}
