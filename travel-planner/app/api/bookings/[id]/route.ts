import { route, readJson } from "@/lib/api";
import { updateBooking, deleteBooking } from "@/lib/services/booking";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, async () => updateBooking(id, await readJson(req)));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => deleteBooking(id));
}
