import { route, readJson } from "@/lib/api";
import { getResourceDetail, updateResource, deleteResource } from "@/lib/services/resource";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => getResourceDetail(id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, async () => updateResource(id, await readJson(req)));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => deleteResource(id));
}
