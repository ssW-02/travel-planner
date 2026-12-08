import { Errors } from "@/lib/errors";
import { route } from "@/lib/api";
import { saveCoverUpload } from "@/lib/services/cover";

export const dynamic = "force-dynamic";

/** 上传一张封面图，返回 { url }；前端再把这个 url 写进旅行的 coverUrl */
export async function POST(req: Request) {
  const contentType = req.headers.get("content-type") ?? "";
  const fail = (message: string) =>
    route(req, async () => {
      throw Errors.invalid(message);
    });

  if (!contentType.includes("multipart/form-data")) {
    return fail("请使用表单上传图片");
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return fail("未收到图片文件");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  return route(req, () => saveCoverUpload({ buffer, mimeType: file.type }));
}
