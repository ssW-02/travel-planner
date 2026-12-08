import { route, readJson } from "@/lib/api";
import { listItineraries, createItinerary } from "@/lib/services/itinerary";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => listItineraries(id));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () =>
    createItinerary(id, {
      name: body.name ? String(body.name) : undefined,
      description: body.description ? String(body.description) : null,
    })
  );
}
