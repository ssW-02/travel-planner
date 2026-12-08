import path from "node:path";
import { nanoid } from "nanoid";
import { Errors } from "@/lib/errors";
import { getObject, putObject } from "@/lib/storage";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/upload-limits";

export { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES };
export const MAX_TEXT_LENGTH = 50000;

/** 资料图片在存储里的前缀；封面用 covers/，两者互不干扰 */
export const UPLOAD_PREFIX = "uploads/";

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export function validateImage(input: {
  mimeType: string;
  size: number;
  filename?: string;
}) {
  if (!ALLOWED_IMAGE_TYPES.includes(input.mimeType as never)) {
    throw Errors.invalid("仅支持 JPG、PNG、WebP 格式的图片");
  }
  if (input.size <= 0) {
    throw Errors.invalid("图片内容为空，请重新选择");
  }
  if (input.size > MAX_IMAGE_BYTES) {
    throw Errors.invalid("图片超过 10MB，请压缩后再上传");
  }
}

/**
 * 保存上传的图片，返回存进数据库的相对路径（不含前缀）。
 * 落到哪里由 lib/storage 决定：线上是 R2，本地测试与无绑定环境是磁盘。
 */
export async function saveUpload(
  buffer: Uint8Array,
  mimeType: string,
  filenameHint = "upload"
): Promise<{ relativePath: string }> {
  const ext = EXT_BY_MIME[mimeType] ?? path.extname(filenameHint) ?? "";
  const safeName = `${Date.now()}-${nanoid(8)}${ext}`;
  await putObject(`${UPLOAD_PREFIX}${safeName}`, buffer, mimeType);
  return { relativePath: safeName };
}

/** 读回上传的图片内容（识别图片资料时转 data URL 用） */
export async function readUpload(relativePath: string): Promise<Uint8Array | null> {
  return getObject(`${UPLOAD_PREFIX}${relativePath}`);
}
