import { route, readJson } from "@/lib/api";
import { listTravels, createTravel } from "@/lib/services/travel";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return route(req, () => listTravels());
}

export async function POST(req: Request) {
  return route(req, async () => createTravel(await readJson(req)));
}
