import { route } from "@/lib/api";
import { getVersionDetail } from "@/lib/services/version";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(() => getVersionDetail(id));
}
