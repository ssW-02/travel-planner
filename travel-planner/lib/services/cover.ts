import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { Errors } from "@/lib/errors";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, validateImage } from "@/lib/upload";

/**
 * 用户上传的封面图。
 *
 * 落在 UPLOAD_DIR 下的 covers/ 子目录里，通过 /api/covers/<文件名> 读取；
 * 数据库只存这个地址。和资料导入用的图片分开存放，互不影响。
 */

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export const COVER_URL_PREFIX = "/api/covers/";

function coversDir(): string {
  return path.join(process.env.UPLOAD_DIR ?? "./data/uploads", "covers");
}

/** 保存用户上传的封面，返回可以直接写进 coverUrl 的地址 */
export async function saveCoverUpload(input: { buffer: Buffer; mimeType: string }) {
  validateImage({ mimeType: input.mimeType, size: input.buffer.byteLength });
  const ext = EXT_BY_MIME[input.mimeType];
  // validateImage 已校验过类型，这里只是让类型收窄
  if (!ext) throw Errors.invalid("仅支持 JPG、PNG、WebP 格式的图片");

  const filename = `${Date.now()}-${nanoid(8)}${ext}`;
  await mkdir(coversDir(), { recursive: true });
  await writeFile(path.join(coversDir(), filename), input.buffer);
  return { url: `${COVER_URL_PREFIX}${filename}`, filename };
}

/** 只接受 covers/ 目录下的单层文件名，挡住 ../ 这类路径穿越 */
function assertSafeName(name: string): string {
  const ext = path.extname(name).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime || !/^[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(name)) {
    throw Errors.notFound("封面");
  }
  return mime;
}

export async function readCover(name: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const mimeType = assertSafeName(name);
  try {
    return { buffer: await readFile(path.join(coversDir(), name)), mimeType };
  } catch {
    throw Errors.notFound("封面");
  }
}

export { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES };
