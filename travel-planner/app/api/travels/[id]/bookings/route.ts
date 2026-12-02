import { route, readJson } from "@/lib/api";
import { listBookings, createBooking } from "@/lib/services/booking";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(() => listBookings(id));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(async () => createBooking(id, await readJson(req)));
}
