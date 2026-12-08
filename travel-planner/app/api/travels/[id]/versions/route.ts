import { route, readJson } from "@/lib/api";
import { listVersions, createSnapshot } from "@/lib/services/version";
import { Errors } from "@/lib/errors";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => listVersions(id));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, async () => {
    const itineraryId = String(body.itineraryId ?? "");
    if (!itineraryId) throw Errors.invalid("缺少要归档的行程");
    return createSnapshot(id, itineraryId, "manual", "用户主动创建的版本快照");
  });
}
