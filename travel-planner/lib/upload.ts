import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { Errors } from "@/lib/errors";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_TEXT_LENGTH = 50000;

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export function uploadDir(): string {
  return process.env.UPLOAD_DIR ?? "./data/uploads";
}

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

/** 落盘并返回相对路径（数据库只存相对路径） */
export async function saveUpload(
  buffer: Buffer,
  mimeType: string,
  filenameHint = "upload"
): Promise<{ relativePath: string; absolutePath: string }> {
  const ext = EXT_BY_MIME[mimeType] ?? path.extname(filenameHint) ?? "";
  const safeName = `${Date.now()}-${nanoid(8)}${ext}`;
  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  const absolutePath = path.resolve(dir, safeName);
  await writeFile(absolutePath, buffer);
  return { relativePath: safeName, absolutePath };
}

export function resolveUpload(relativePath: string): string {
  return path.resolve(uploadDir(), relativePath);
}
