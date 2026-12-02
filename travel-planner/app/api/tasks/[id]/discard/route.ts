import { route } from "@/lib/api";
import { discardProposal } from "@/lib/services/plan";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(() => discardProposal(id));
}
