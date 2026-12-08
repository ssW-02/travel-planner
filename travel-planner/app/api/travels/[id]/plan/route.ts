import { route, readJson } from "@/lib/api";
import { generatePlan } from "@/lib/services/plan";

export const maxDuration = 180;
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () =>
    generatePlan(id, {
      instruction: body.instruction ? String(body.instruction) : undefined,
    })
  );
}
