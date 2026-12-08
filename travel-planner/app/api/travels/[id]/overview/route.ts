import { route } from "@/lib/api";
import { getOverview } from "@/lib/services/travel";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(req, () => getOverview(id));
}
