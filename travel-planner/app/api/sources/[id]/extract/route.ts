import { route } from "@/lib/api";
import { extractSource } from "@/lib/services/extract";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return route(req, () => extractSource(id));
}
