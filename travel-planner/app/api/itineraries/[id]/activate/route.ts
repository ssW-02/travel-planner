import { route } from "@/lib/api";
import { activateItinerary } from "@/lib/services/itinerary";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(() => activateItinerary(id));
}
