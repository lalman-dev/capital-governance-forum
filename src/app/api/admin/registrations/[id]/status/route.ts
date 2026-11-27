import { handleAdminRegistrationStatusPatch } from "@/lib/registration/admin-api";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleAdminRegistrationStatusPatch(request, id);
}
