import { route, readJson } from "@/lib/api";
import { listResources, createResource } from "@/lib/services/resource";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const url = new URL(req.url);
  return route(req, () =>
    listResources(id, {
      category: url.searchParams.get("category") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
    })
  );
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, async () => createResource(id, await readJson(req)));
}
