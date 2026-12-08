import type { Source } from "@/prisma-client";
import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { fetchArticle } from "@/lib/fetch-url";
import { saveUpload, validateImage, MAX_TEXT_LENGTH } from "@/lib/upload";
import { getTravelOrThrow } from "./travel";
import { safeJson } from "@/lib/utils";

export type SourceDTO = Omit<Source, "extractedData"> & {
  extractedData: unknown | null;
  resourceCount: number;
};

export function serializeSource(
  s: Source & { _count?: { resourceLinks: number } }
): SourceDTO {
  return {
    ...s,
    extractedData: s.extractedData ? safeJson<unknown>(s.extractedData, null) : null,
    resourceCount: s._count?.resourceLinks ?? 0,
  };
}

function deriveTitle(text: string, fallback: string): string {
  const line = text.trim().split("\n").find((l) => l.trim().length > 0) ?? "";
  const clean = line.trim();
  if (!clean) return fallback;
  return clean.length > 24 ? `${clean.slice(0, 24)}…` : clean;
}

export async function listSources(travelId: string) {
  await getTravelOrThrow(travelId);
  const rows = await prisma.source.findMany({
    where: { travelId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { resourceLinks: true } } },
  });
  return rows.map(serializeSource);
}

export async function getSourceOrThrow(id: string) {
  const s = await prisma.source.findUnique({
    where: { id },
    include: { _count: { select: { resourceLinks: true } } },
  });
  if (!s) throw Errors.notFound("资料");
  return s;
}

export async function createTextSource(
  travelId: string,
  input: { text: string; title?: string }
) {
  await getTravelOrThrow(travelId);
  const text = (input.text ?? "").trim();
  if (!text) throw Errors.invalid("请粘贴攻略文字后再导入");
  if (text.length > MAX_TEXT_LENGTH) {
    throw Errors.invalid(`文字内容超过 ${MAX_TEXT_LENGTH} 字，请分段导入`);
  }
  const source = await prisma.source.create({
    data: {
      travelId,
      sourceType: "text",
      title: input.title?.trim() || deriveTitle(text, "粘贴的文字攻略"),
      rawText: text,
      status: "pending",
    },
  });
  return serializeSource(source);
}

export async function createUrlSource(
  travelId: string,
  input: { url: string; title?: string },
  opts: { fetchImpl?: typeof fetch } = {}
) {
  await getTravelOrThrow(travelId);
  const url = (input.url ?? "").trim();
  if (!url) throw Errors.invalid("请填写攻略网页链接");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw Errors.invalid("链接格式不正确，请填写完整网址（含 http:// 或 https://）");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw Errors.invalid("仅支持 http 或 https 链接");
  }

  const result = await fetchArticle(url, { fetchImpl: opts.fetchImpl });

  if (!result.ok) {
    // 保留用户输入的 URL，明确标记读取失败，不伪装成已识别资料
    const source = await prisma.source.create({
      data: {
        travelId,
        sourceType: "url",
        title: input.title?.trim() || url,
        originalUrl: url,
        rawText: null,
        status: "failed",
        errorMessage: result.error,
      },
    });
    return { source: serializeSource(source), readable: false, warning: result.error };
  }

  const source = await prisma.source.create({
    data: {
      travelId,
      sourceType: "url",
      title: input.title?.trim() || result.title,
      originalUrl: url,
      rawText: result.text,
      status: "pending",
    },
  });
  return { source: serializeSource(source), readable: true, warning: null };
}

export async function createImageSource(
  travelId: string,
  input: { buffer: Buffer; mimeType: string; filename?: string; title?: string }
) {
  await getTravelOrThrow(travelId);
  validateImage({ mimeType: input.mimeType, size: input.buffer.byteLength });

  const { relativePath } = await saveUpload(input.buffer, input.mimeType, input.filename);
  const source = await prisma.source.create({
    data: {
      travelId,
      sourceType: "image",
      title: input.title?.trim() || input.filename || "上传的攻略截图",
      filePath: relativePath,
      status: "pending",
    },
  });
  return serializeSource(source);
}

export async function deleteSource(id: string) {
  await getSourceOrThrow(id);
  await prisma.source.delete({ where: { id } });
  return { deleted: true };
}
