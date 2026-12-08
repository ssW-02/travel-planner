import { route, readJson } from "@/lib/api";
import { applyProposal } from "@/lib/services/plan";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () =>
    applyProposal(id, {
      proposalIndex: body.proposalIndex != null ? Number(body.proposalIndex) : 0,
      acceptedChangeIds: Array.isArray(body.acceptedChangeIds)
        ? (body.acceptedChangeIds as string[])
        : undefined,
    })
  );
}
