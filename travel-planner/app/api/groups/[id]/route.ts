import { route, readJson } from "@/lib/api";
import { deleteGroup, updateGroup } from "@/lib/services/group";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, async () => updateGroup(id, await readJson(req)));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => deleteGroup(id));
}
