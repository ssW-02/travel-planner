import { route, readJson } from "@/lib/api";
import {
  getExtraction,
  updateExtractedItem,
  deleteExtractedItem,
  confirmExtraction,
} from "@/lib/services/extract";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => getExtraction(id));
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  const index = Number(body.index);
  return route(req, () => updateExtractedItem(id, index, (body.patch ?? {}) as never));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const url = new URL(req.url);
  const index = Number(url.searchParams.get("index") ?? "-1");
  return route(req, () => deleteExtractedItem(id, index));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await readJson(req);
  return route(req, () => confirmExtraction(id, (body.items ?? []) as never));
}
