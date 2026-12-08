import { route, readJson } from "@/lib/api";
import { Errors } from "@/lib/errors";
import {
  listSources,
  createTextSource,
  createUrlSource,
  createImageSource,
} from "@/lib/services/source";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return route(req, () => listSources(id));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      return route(req, () =>
        createImageSource(id, {
          buffer,
          mimeType: file.type,
          filename: file.name,
        })
      );
    }
    const text = form.get("text");
    if (typeof text === "string") {
      return route(req, () =>
        createTextSource(id, {
          text,
          title: (form.get("title") as string) || undefined,
        })
      );
    }
    return route(req, async () => {
      throw Errors.invalid("未收到可导入的内容");
    });
  }

  const body = await readJson(req);
  const type = String(body.type ?? "");

  if (type === "text") {
    return route(req, () =>
      createTextSource(id, {
        text: String(body.text ?? ""),
        title: body.title ? String(body.title) : undefined,
      })
    );
  }
  if (type === "url") {
    return route(req, () =>
      createUrlSource(id, {
        url: String(body.url ?? ""),
        title: body.title ? String(body.title) : undefined,
      })
    );
  }

  return route(req, async () => {
    throw Errors.invalid("不支持的导入方式");
  });
}
