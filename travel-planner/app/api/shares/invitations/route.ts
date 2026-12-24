import { route } from "@/lib/api";
import { listMyInvitations } from "@/lib/services/share";

export const dynamic = "force-dynamic";

/** GET /api/shares/invitations —— 我的待接受邀请 */
export async function GET(req: Request) {
  return route(req, () => listMyInvitations());
}
