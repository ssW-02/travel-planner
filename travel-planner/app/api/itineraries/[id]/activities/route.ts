import { route, readJson } from "@/lib/api";
import { createActivity } from "@/lib/services/itinerary";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(async () => createActivity(id, await readJson(req)));
}
