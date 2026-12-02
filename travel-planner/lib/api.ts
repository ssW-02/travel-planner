import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";

export function jsonOk(data: unknown, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function jsonError(e: unknown) {
  const { status, body } = errorResponse(e);
  return NextResponse.json(body, { status });
}

export async function route<T>(fn: () => Promise<T>) {
  try {
    return jsonOk(await fn());
  } catch (e) {
    return jsonError(e);
  }
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}
