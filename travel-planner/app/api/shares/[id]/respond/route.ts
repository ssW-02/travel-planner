import { route, readJson } from "@/lib/api";
import { respondInvitation } from "@/lib/services/share";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/shares/:id/respond —— 被邀请人接受或拒绝 */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () => respondInvitation(id, body));
}
