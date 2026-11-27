import { handleRegistrationTokenGet } from "@/lib/registration/api";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleRegistrationTokenGet();
}
