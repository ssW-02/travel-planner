import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * 文件存储层：用户上传的封面与资料图片。
 *
 * 部署在 Workers 上时没有磁盘，按可用 binding 自动选驱动，优先级：
 *   1. R2（binding 名 UPLOADS）—— 需要开通 R2 订阅（要绑卡），最省事、成本最低
 *   2. KV（binding 名 FILES）—— 免费计划自带、不需要绑卡，单值上限 25MB
 *   3. 磁盘（UPLOAD_DIR）—— 本地开发与测试
 * 三者对上层接口完全一致，换驱动不用改业务代码。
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

/** 只用到 KV 的这一小撮能力，方便测试注入假实现 */
type KvLike = {
  get(key: string, type: "arrayBuffer"): Promise<ArrayBuffer | null>;
  put(
    key: string,
    value: ArrayBuffer | Uint8Array,
    options?: { metadata?: Record<string, unknown> }
  ): Promise<void>;
  delete(key: string): Promise<void>;
};

type Bindings = { UPLOADS?: unknown; FILES?: unknown };

let cachedBindings: Bindings | null | undefined;

/** 取 Cloudflare binding；非 Worker 环境（构建期、vitest）拿不到，返回 null */
function resolveBindings(): Bindings | null {
  if (cachedBindings !== undefined) return cachedBindings;
  try {
    const { env } = getCloudflareContext();
    cachedBindings = (env as unknown as Bindings) ?? null;
  } catch {
    cachedBindings = null;
  }
  return cachedBindings;
}

function resolveBucket(): BucketLike | null {
  return (resolveBindings()?.UPLOADS as BucketLike | undefined) ?? null;
}

function resolveKv(): KvLike | null {
  return (resolveBindings()?.FILES as KvLike | undefined) ?? null;
}

/** 测试用：清掉 binding 缓存，让下一轮重新解析 */
export function __resetStorageCache(): void {
  cachedBindings = undefined;
}

function uploadRoot(): string {
  return process.env.UPLOAD_DIR ?? "./data/uploads";
}

/**
 * 只有两种 binding 都不存在时才落磁盘。
 * vitest 里没有 Cloudflare binding，自然走磁盘，不需要额外开关。
 */
function useDisk(): boolean {
  return resolveBucket() === null && resolveKv() === null;
}

function diskPath(key: string): string {
  return path.resolve(uploadRoot(), key);
}

export async function putObject(
  key: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const bucket = resolveBucket();
  if (bucket) {
    await bucket.put(key, bytes, { httpMetadata: { contentType } });
    return;
  }
  const kv = resolveKv();
  if (kv) {
    // KV 没有 httpMetadata，contentType 放 metadata 里，读的时候由调用方按 key 后缀兜底
    await kv.put(key, bytes, { metadata: { contentType } });
    return;
  }
  const file = diskPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

export async function getObject(key: string): Promise<Uint8Array | null> {
  const bucket = resolveBucket();
  if (bucket) {
    const obj = await bucket.get(key);
    if (!obj) return null;
    return new Uint8Array(await obj.arrayBuffer());
  }
  const kv = resolveKv();
  if (kv) {
    const buf = await kv.get(key, "arrayBuffer");
    return buf ? new Uint8Array(buf) : null;
  }
  try {
    return new Uint8Array(await readFile(diskPath(key)));
  } catch {
    return null;
  }
}

export async function deleteObject(key: string): Promise<void> {
  const bucket = resolveBucket();
  if (bucket) {
    await bucket.delete(key);
    return;
  }
  const kv = resolveKv();
  if (kv) {
    await kv.delete(key);
    return;
  }
  const { unlink } = await import("node:fs/promises");
  try {
    await unlink(diskPath(key));
  } catch {
    // 已经不在了，按删除成功处理
  }
}

/** 当前使用哪个驱动，供健康检查与日志诊断 */
export function storageDriver(): "r2" | "kv" | "disk" {
  if (resolveBucket()) return "r2";
  if (resolveKv()) return "kv";
  return "disk";
}
