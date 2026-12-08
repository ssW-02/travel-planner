import { route } from "@/lib/api";
import { findDuplicates } from "@/lib/services/resource";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(req, () => findDuplicates(id));
}
