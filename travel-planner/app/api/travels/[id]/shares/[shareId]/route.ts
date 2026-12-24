import { route } from "@/lib/api";
import { removeMember } from "@/lib/services/share";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; shareId: string }> };

/** DELETE /api/travels/:id/shares/:shareId —— owner 移除成员/撤邀请；协作者退出 */
export async function DELETE(req: Request, { params }: Ctx) {
  const { id, shareId } = await params;
  return route(req, () => removeMember(id, shareId));
}
