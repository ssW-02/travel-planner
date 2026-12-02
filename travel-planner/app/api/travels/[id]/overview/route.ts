import { route } from "@/lib/api";
import { getOverview } from "@/lib/services/travel";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(() => getOverview(id));
}
