import path from "node:path";
import { prisma } from "@/lib/db";
import { readEnv } from "@/lib/env";
import { Errors } from "@/lib/errors";
import { normalizeName, safeJson } from "@/lib/utils";
import { readUpload } from "@/lib/upload";
import { getDefaultClient, type AiClient } from "@/lib/ai/client";
import { EXTRACT_SYSTEM_PROMPT, buildExtractUserPrompt } from "@/lib/ai/prompts";
import {
  RESOURCE_CATEGORY_VALUES,
  coerceCategories,
  extractionResultSchema,
  toExtractedItem,
  type ExtractedItem,
} from "@/lib/ai/schemas";
import { assertNoRunningTask, runAiTask } from "@/lib/ai/runner";
import { getSourceOrThrow, serializeSource } from "./source";
import { runInTx } from "@/lib/db/tx";

export type ExtractionPayload = { resources: ExtractedItem[]; warnings: string[] };

function readPayload(raw: string | null): ExtractionPayload {
  if (!raw) return { resources: [], warnings: [] };
  const parsed = safeJson<ExtractionPayload | ExtractedItem[]>(raw, {
    resources: [],
    warnings: [],
  });
  if (Array.isArray(parsed)) return { resources: parsed, warnings: [] };
  return { resources: parsed.resources ?? [], warnings: parsed.warnings ?? [] };
}

async function imageToDataUrl(filePath: string): Promise<string> {
  const bytes = await readUpload(filePath);
  if (!bytes) throw Errors.invalid("该图片资料的文件已丢失，请重新上传");
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/**
 * 图片识别用的模型。配置为空时回落到 AI_MODEL——
 * 此时若文本模型不支持视觉，会由模型服务方返回错误，界面上能看到明确提示，
 * 不会静默把图片当成空文本处理。
 */
/** 图片识别单次输出上限：取主流视觉模型的下限，兼容性优先 */
export const VISION_MAX_TOKENS = 1024;

export function visionModel(): string | undefined {
  const m = (readEnv("AI_VISION_MODEL") ?? "").trim();
  return m || undefined;
}

/** 触发一次资料识别：pending → extracting → reviewing / failed */
export async function extractSource(
  sourceId: string,
  deps: { client?: AiClient } = {}
) {
  const source = await getSourceOrThrow(sourceId);

  if (source.status === "extracting") {
    throw Errors.conflict("该资料正在识别中，请稍候");
  }
  if (source.sourceType === "image" && !source.filePath) {
    throw Errors.invalid("该图片资料缺少文件，请重新上传");
  }
  if (source.sourceType !== "image" && !source.rawText) {
    throw Errors.invalid("该资料没有可识别的内容（网页可能未能读取），请改用截图或粘贴文字");
  }

  await assertNoRunningTask(source.travelId, "extract");

  // 客户端必须在改状态之前取：未配置密钥时这里会抛错，
  // 若先标记 extracting 再取客户端，资料会永久卡在「识别中」，用户无法重试。
  const client = deps.client ?? getDefaultClient();

  await prisma.source.update({
    where: { id: sourceId },
    data: { status: "extracting", errorMessage: null },
  });

  try {
    const images =
      source.sourceType === "image" && source.filePath
        ? [await imageToDataUrl(source.filePath)]
        : undefined;

    const { task, data } = await runAiTask({
      travelId: source.travelId,
      taskType: "extract",
      inputData: {
        sourceId,
        sourceType: source.sourceType,
        title: source.title,
        textLength: source.rawText?.length ?? 0,
      },
      schema: extractionResultSchema,
      preprocess: (raw) => coerceCategories(raw, RESOURCE_CATEGORY_VALUES),
      call: (hint) =>
        client.chat({
          system: EXTRACT_SYSTEM_PROMPT,
          user: buildExtractUserPrompt({
            sourceType: source.sourceType,
            title: source.title,
            text: source.rawText,
          }),
          images,
          // 视觉模型的输出上限普遍比文本模型小得多（glm-4v-flash 只有 1024），
          // 这里显式收窄，避免每张图都先撞一次 400 再重试
          maxTokens: images && images.length > 0 ? VISION_MAX_TOKENS : undefined,
          retryHint: hint,
          model: images && images.length > 0 ? visionModel() : undefined,
        }),
    });

    const payload: ExtractionPayload = {
      resources: data.resources.map(toExtractedItem),
      warnings: data.warnings ?? [],
    };

    const updated = await prisma.source.update({
      where: { id: sourceId },
      data: {
        status: "reviewing",
        extractedData: JSON.stringify(payload),
        errorMessage: null,
      },
      include: { _count: { select: { resourceLinks: true } } },
    });

    return { source: serializeSource(updated), payload, taskId: task.id };
  } catch (e) {
    const message = e instanceof Error ? e.message : "识别失败";
    await prisma.source.update({
      where: { id: sourceId },
      data: { status: "failed", errorMessage: message },
    });
    throw e;
  }
}

export async function getExtraction(sourceId: string) {
  const source = await getSourceOrThrow(sourceId);
  return {
    source: serializeSource(source),
    payload: readPayload(source.extractedData),
  };
}

export async function updateExtractedItem(
  sourceId: string,
  index: number,
  patch: Partial<ExtractedItem>
) {
  const source = await getSourceOrThrow(sourceId);
  const payload = readPayload(source.extractedData);
  const item = payload.resources[index];
  if (!item) throw Errors.notFound("识别结果");

  payload.resources[index] = {
    ...item,
    ...patch,
    name: (patch.name ?? item.name).trim(),
  };
  const updated = await prisma.source.update({
    where: { id: sourceId },
    data: { extractedData: JSON.stringify(payload) },
    include: { _count: { select: { resourceLinks: true } } },
  });
  return { source: serializeSource(updated), payload };
}

export async function deleteExtractedItem(sourceId: string, index: number) {
  const source = await getSourceOrThrow(sourceId);
  const payload = readPayload(source.extractedData);
  if (!payload.resources[index]) throw Errors.notFound("识别结果");
  payload.resources.splice(index, 1);
  const isEmpty = payload.resources.length === 0;
  const updated = await prisma.source.update({
    where: { id: sourceId },
    data: {
      extractedData: isEmpty ? null : JSON.stringify(payload),
      status: isEmpty ? "done" : "reviewing",
    },
    include: { _count: { select: { resourceLinks: true } } },
  });
  return { source: serializeSource(updated), payload };
}

export type ConfirmItem = {
  name: string;
  category: string;
  address?: string | null;
  description?: string | null;
  recommendationReason?: string | null;
  estimatedDuration?: number | null;
  quote?: string | null;
};

/**
 * 确认识别结果 → 写入资源库。
 * 增量添加：同名资源只补来源关联，绝不覆盖用户已确认的字段（PRD 5.3）。
 */
export async function confirmExtraction(sourceId: string, items: ConfirmItem[]) {
  const source = await getSourceOrThrow(sourceId);
  if (!items || items.length === 0) throw Errors.invalid("请至少选择一条要确认的内容");

  const travelId = source.travelId;
  let created = 0;
  let linked = 0;

  const result = await runInTx(async (tx) => {
    for (const raw of items) {
      const name = (raw.name ?? "").trim();
      if (!name) continue;
      const nameNormalized = normalizeName(name);

      const existing = await tx.resource.findFirst({
        where: { travelId, nameNormalized },
      });

      let resourceId: string;
      if (existing) {
        resourceId = existing.id;
        linked += 1;
      } else {
        const r = await tx.resource.create({
          data: {
            travelId,
            name,
            nameNormalized,
            category: raw.category ?? "other",
            address: raw.address ?? null,
            description: raw.description ?? null,
            recommendationReason: raw.recommendationReason ?? null,
            estimatedDuration: raw.estimatedDuration ?? null,
            userStatus: "want",
          },
        });
        resourceId = r.id;
        created += 1;
      }

      await tx.resourceSource.upsert({
        where: { resourceId_sourceId: { resourceId, sourceId } },
        create: { resourceId, sourceId, quote: raw.quote ?? null },
        update: {},
      });
    }

    const payload = readPayload(source.extractedData);
    const confirmedNames = new Set(items.map((i) => normalizeName(i.name ?? "")));
    const remaining = payload.resources.filter(
      (r) => !confirmedNames.has(normalizeName(r.name))
    );

    const updated = await tx.source.update({
      where: { id: sourceId },
      data: {
        extractedData: remaining.length > 0 ? JSON.stringify({ ...payload, resources: remaining }) : null,
        status: remaining.length > 0 ? "reviewing" : "done",
      },
      include: { _count: { select: { resourceLinks: true } } },
    });

    return updated;
  });

  return {
    source: serializeSource(result),
    created,
    linked,
    remaining: readPayload(result.extractedData).resources.length,
  };
}
