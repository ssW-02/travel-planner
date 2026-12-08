import { route } from "@/lib/api";
import { getProposalDiff } from "@/lib/services/plan";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const index = Number(url.searchParams.get("proposalIndex") ?? "0");
  return route(req, () => getProposalDiff(id, index));
}
