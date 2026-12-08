import { route, readJson } from "@/lib/api";
import { listBookings, createBooking } from "@/lib/services/booking";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => listBookings(id));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, async () => createBooking(id, await readJson(req)));
}
