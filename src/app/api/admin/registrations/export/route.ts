import { handleAdminRegistrationsExportGet } from "@/lib/registration/admin-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleAdminRegistrationsExportGet(request);
}
