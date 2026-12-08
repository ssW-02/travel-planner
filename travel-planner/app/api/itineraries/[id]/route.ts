import { route } from "@/lib/api";
import { getItinerary } from "@/lib/services/itinerary";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(req, () => getItinerary(id));
}
