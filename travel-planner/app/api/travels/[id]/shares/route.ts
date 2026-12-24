import { route, readJson } from "@/lib/api";
import { listShares, inviteMember } from "@/lib/services/share";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/travels/:id/shares —— 成员列表，owner 和协作者都能看 */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => listShares(id));
}

/** POST /api/travels/:id/shares —— owner 按用户名邀请同行者 */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () => inviteMember(id, body));
}
