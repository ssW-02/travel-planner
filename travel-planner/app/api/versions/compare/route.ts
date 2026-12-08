import { route } from "@/lib/api";
import { Errors } from "@/lib/errors";
import { getVersionDetail, diffSnapshots } from "@/lib/services/version";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const a = url.searchParams.get("a");
  const b = url.searchParams.get("b");
  return route(req, async () => {
    if (!a || !b) throw Errors.invalid("缺少要对比的两个版本");
    const [va, vb] = await Promise.all([getVersionDetail(a), getVersionDetail(b)]);
    return {
      a: { id: va.id, versionNumber: va.versionNumber, changeDescription: va.changeDescription },
      b: { id: vb.id, versionNumber: vb.versionNumber, changeDescription: vb.changeDescription },
      entries: diffSnapshots(va.snapshot, vb.snapshot),
    };
  });
}
