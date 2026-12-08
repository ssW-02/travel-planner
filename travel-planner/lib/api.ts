import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { requireUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/auth/context";

export function jsonOk(data: unknown, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function jsonError(e: unknown) {
  const { status, body } = errorResponse(e);
  return NextResponse.json(body, { status });
}

/**
 * 受保护接口的统一入口：先验会话，再在「当前账号」上下文里执行。
 *
 * 参数里必须带 req —— 这样少写一个 req，TypeScript 就会报错，
 * 而不会悄悄留下一个不校验身份、也不做归属过滤的接口。
 */
export async function route<T>(
  req: Request,
  fn: (ctx: { userId: string }) => Promise<T>
) {
  try {
    const user = await requireUser(req);
    return jsonOk(await runAsUser(user.id, () => fn({ userId: user.id })));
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
