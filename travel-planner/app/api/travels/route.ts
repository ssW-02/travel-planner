import { route, readJson } from "@/lib/api";
import { listTravels, createTravel } from "@/lib/services/travel";

export const dynamic = "force-dynamic";

export async function GET() {
  return route(() => listTravels());
}

export async function POST(req: Request) {
  return route(async () => createTravel(await readJson(req)));
}
