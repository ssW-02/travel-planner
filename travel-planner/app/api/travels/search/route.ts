import { route } from "@/lib/api";
import { searchTravels } from "@/lib/services/travel-search";

export const dynamic = "force-dynamic";

/** 落地页搜索：/api/travels/search?destination=京都&date=2026-04-03&travelers=2 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  return route(req, () =>
    searchTravels({
      destination: url.searchParams.get("destination") ?? "",
      date: url.searchParams.get("date") ?? "",
      travelers: url.searchParams.get("travelers") ?? "",
    })
  );
}
