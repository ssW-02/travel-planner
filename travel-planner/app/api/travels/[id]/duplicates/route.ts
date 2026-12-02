import { route } from "@/lib/api";
import { findDuplicates } from "@/lib/services/resource";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(() => findDuplicates(id));
}
