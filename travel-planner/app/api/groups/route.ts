import { route, readJson } from "@/lib/api";
import { createGroup, getHomeGroups } from "@/lib/services/group";

export const dynamic = "force-dynamic";

/** 首页一次性拿到「分组 + 旅行」，少两次往返 */
export async function GET() {
  return route(() => getHomeGroups());
}

export async function POST(req: Request) {
  return route(async () => createGroup(await readJson(req)));
}
