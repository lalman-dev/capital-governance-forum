import { handleRegistrationPost } from "@/lib/registration/api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRegistrationPost(request);
}
