import { route, readJson } from "@/lib/api";
import { getTravel, updateTravel, deleteTravel } from "@/lib/services/travel";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => getTravel(id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () => updateTravel(id, body));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => deleteTravel(id));
}
