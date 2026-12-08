import { route, readJson } from "@/lib/api";
import { updateActivity, deleteActivity } from "@/lib/services/itinerary";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, async () => updateActivity(id, await readJson(req)));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => deleteActivity(id));
}
