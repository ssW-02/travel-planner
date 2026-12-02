import { route } from "@/lib/api";
import { deleteSource } from "@/lib/services/source";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(() => deleteSource(id));
}
