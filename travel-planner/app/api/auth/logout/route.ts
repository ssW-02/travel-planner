import { jsonError, jsonOk } from "@/lib/api";
import { expiredCookie, revokeSession, tokenFromRequest } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await revokeSession(tokenFromRequest(req));
    const res = jsonOk({ signedOut: true });
    res.headers.append("Set-Cookie", expiredCookie());
    return res;
  } catch (e) {
    return jsonError(e);
  }
}
