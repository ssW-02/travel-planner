import { jsonError, jsonOk, readJson } from "@/lib/api";
import { loginUser } from "@/lib/services/auth";
import { sessionCookie } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { user, token, expiresAt } = await loginUser(await readJson(req));
    const res = jsonOk({ user });
    res.headers.append("Set-Cookie", sessionCookie(token, expiresAt));
    return res;
  } catch (e) {
    return jsonError(e);
  }
}
