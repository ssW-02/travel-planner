import { route, readJson } from "@/lib/api";
import { getTravel, updateTravel, deleteTravel } from "@/lib/services/travel";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(() => getTravel(id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(() => updateTravel(id, body));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(() => deleteTravel(id));
}
