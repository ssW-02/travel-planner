/**
 * 上传限制：客户端和服务端共用同一份规则。
 * 这里不能依赖 node 内置模块，浏览器端也要能直接 import。
 */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** 一次最多选多少张，避免一次拖入上百张把页面拖死 */
export const MAX_BATCH_COUNT = 20;

export type FileLike = {
  name: string;
  size: number;
  type: string;
  lastModified?: number;
};

export type BatchPlan<T extends FileLike> = {
  accepted: T[];
  rejected: Array<{ file: T; reason: string }>;
};

export function fileKey(f: FileLike): string {
  return `${f.name}::${f.size}::${f.lastModified ?? 0}`;
}

/**
 * 批量上传前的预检：格式、空文件、大小、重复、数量上限。
 * 纯函数，不碰 DOM，便于测试；页面拿到结果后只上传 accepted。
 */
export function planUploadBatch<T extends FileLike>(
  files: readonly T[],
  opts: { maxCount?: number; existingKeys?: Iterable<string> } = {}
): BatchPlan<T> {
  const maxCount = opts.maxCount ?? MAX_BATCH_COUNT;
  const seen = new Set<string>(opts.existingKeys ?? []);
  const accepted: T[] = [];
  const rejected: Array<{ file: T; reason: string }> = [];

  for (const file of files) {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type as never)) {
      rejected.push({ file, reason: `${file.name}：不是 JPG / PNG / WebP 图片` });
      continue;
    }
    if (file.size <= 0) {
      rejected.push({ file, reason: `${file.name}：文件内容为空` });
      continue;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      rejected.push({ file, reason: `${file.name}：超过 10MB` });
      continue;
    }
    const key = fileKey(file);
    if (seen.has(key)) {
      rejected.push({ file, reason: `${file.name}：已经在列表里了` });
      continue;
    }
    if (accepted.length >= maxCount) {
      rejected.push({ file, reason: `${file.name}：一次最多 ${maxCount} 张` });
      continue;
    }
    seen.add(key);
    accepted.push(file);
  }

  return { accepted, rejected };
}

/** 上传结果的汇总文案：全成功、部分失败、全失败三种说法 */
export function summarizeUpload(
  total: number,
  failures: Array<{ name: string; reason: string }>
): { tone: "success" | "warn" | "error"; message: string } {
  if (total === 0) return { tone: "error", message: "没有可上传的图片" };
  if (failures.length === 0) return { tone: "success", message: `${total} 张图片已导入` };
  if (failures.length === total) {
    return { tone: "error", message: `${total} 张图片全部上传失败：${failures[0].reason}` };
  }
  return {
    tone: "warn",
    message: `成功 ${total - failures.length} 张，失败 ${failures.length} 张：${failures[0].reason}`,
  };
}
