import { route, readJson } from "@/lib/api";
import { mergeResources } from "@/lib/services/resource";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await readJson(req);
  return route(req, () =>
    mergeResources(String(body.primaryId ?? ""), (body.mergeIds ?? []) as string[])
  );
}
