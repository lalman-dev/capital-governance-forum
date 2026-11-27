import { handleAdminRegistrationDetailGet } from "@/lib/registration/admin-api";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleAdminRegistrationDetailGet(request, id);
}
