import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * 文件存储层：用户上传的封面与资料图片。
 *
 * 部署在 Workers 上时没有磁盘，读写一律走 R2（binding 名 UPLOADS）；
 * 本地测试与没有 binding 的环境自动回退到磁盘（UPLOAD_DIR），
 * 这样测试不必依赖 miniflare，历史文件也还能直接读。
 *
 * key 统一是「前缀/文件名」，例如 covers/1712-abc.jpg。
 * 数据库里只存这个 key，对外 URL 仍由各业务模块拼装，避免把存储细节泄露到数据里。
 */

type R2ObjectBodyLike = {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
};

type BucketLike = {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
};

let cachedBucket: BucketLike | null | undefined;

/** 取 R2 binding；非 Worker 环境（构建期、vitest）拿不到，返回 null */
function resolveBucket(): BucketLike | null {
  if (cachedBucket !== undefined) return cachedBucket;
  try {
    const { env } = getCloudflareContext();
    const bucket = (env as unknown as Record<string, unknown>)?.UPLOADS;
    cachedBucket = (bucket as BucketLike) ?? null;
  } catch {
    cachedBucket = null;
  }
  return cachedBucket;
}

function uploadRoot(): string {
  return process.env.UPLOAD_DIR ?? "./data/uploads";
}

/** 测试一律走磁盘：vitest 的 node 环境里没有 Cloudflare binding */
function shouldUseDisk(): boolean {
  if (process.env.VITEST) return true;
  return resolveBucket() === null;
}

function diskPath(key: string): string {
  return path.resolve(uploadRoot(), key);
}

export async function putObject(
  key: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const bucket = shouldUseDisk() ? null : resolveBucket();
  if (bucket) {
    await bucket.put(key, bytes, { httpMetadata: { contentType } });
    return;
  }
  const file = diskPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

export async function getObject(key: string): Promise<Uint8Array | null> {
  const bucket = shouldUseDisk() ? null : resolveBucket();
  if (bucket) {
    const obj = await bucket.get(key);
    if (!obj) return null;
    return new Uint8Array(await obj.arrayBuffer());
  }
  try {
    return new Uint8Array(await readFile(diskPath(key)));
  } catch {
    return null;
  }
}

export async function deleteObject(key: string): Promise<void> {
  const bucket = shouldUseDisk() ? null : resolveBucket();
  if (bucket) {
    await bucket.delete(key);
    return;
  }
  const { unlink } = await import("node:fs/promises");
  try {
    await unlink(diskPath(key));
  } catch {
    // 已经不在了，按删除成功处理
  }
}

/** 存储里正在使用 R2 还是磁盘，供健康检查与日志诊断 */
export function storageDriver(): "r2" | "disk" {
  return shouldUseDisk() ? "disk" : "r2";
}
