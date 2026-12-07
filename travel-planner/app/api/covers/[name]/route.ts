import { jsonError } from "@/lib/api";
import { readCover } from "@/lib/services/cover";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ name: string }> };

/** 读取用户上传的封面图。文件名带时间戳且不重复，可以长期缓存 */
export async function GET(_req: Request, { params }: Ctx) {
  const { name } = await params;
  try {
    const file = await readCover(name);
    return new Response(new Uint8Array(file.buffer), {
      headers: {
        "content-type": file.mimeType,
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch (e) {
    return jsonError(e);
  }
}
