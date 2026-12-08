import { jsonError, jsonOk } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    return jsonOk(await requireUser(req));
  } catch (e) {
    return jsonError(e);
  }
}
