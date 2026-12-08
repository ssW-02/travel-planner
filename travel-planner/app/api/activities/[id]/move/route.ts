import { route, readJson } from "@/lib/api";
import { moveActivity } from "@/lib/services/itinerary";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () =>
    moveActivity(id, {
      travelDate: String(body.travelDate ?? ""),
      toIndex: Number(body.toIndex ?? 0),
    })
  );
}
