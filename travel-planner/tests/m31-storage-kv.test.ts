import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * 存储驱动选择：有 R2 用 R2，没 R2 用 KV，两者都没有才落磁盘。
 * KV 是「没绑卡也能用」的那条路，所以这条分支必须有测试兜着。
 */

const bindings: Record<string, unknown> = {};

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: bindings }),
  initOpenNextCloudflareForDev: () => {},
}));

import {
  putObject,
  getObject,
  deleteObject,
  storageDriver,
  __resetStorageCache,
} from "@/lib/storage";

function fakeR2() {
  const store = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  return {
    store,
    async put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }) {
      store.set(key, { bytes: new Uint8Array(value), contentType: options?.httpMetadata?.contentType });
    },
    async get(key: string) {
      const row = store.get(key);
      if (!row) return null;
      return {
        arrayBuffer: async () => row.bytes.slice().buffer,
        httpMetadata: { contentType: row.contentType },
      };
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function fakeKv() {
  const store = new Map<string, { bytes: Uint8Array; metadata?: Record<string, unknown> }>();
  return {
    store,
    async get(key: string) {
      const row = store.get(key);
      return row ? row.bytes.slice().buffer : null;
    },
    async put(key: string, value: Uint8Array, options?: { metadata?: Record<string, unknown> }) {
      store.set(key, { bytes: new Uint8Array(value), metadata: options?.metadata });
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0a, 0x1a, 0x0a, 0xff]);

beforeEach(() => {
  for (const k of Object.keys(bindings)) delete bindings[k];
  __resetStorageCache();
});

afterEach(async () => {
  await deleteObject("covers/test-kv.bin").catch(() => {});
});

describe("存储驱动选择", () => {
  it("同时有 R2 和 KV 时优先走 R2", async () => {
    const bucket = fakeR2();
    const kv = fakeKv();
    bindings.UPLOADS = bucket;
    bindings.FILES = kv;
    __resetStorageCache();

    expect(storageDriver()).toBe("r2");
    await putObject("covers/test-kv.bin", BYTES, "image/png");

    expect(bucket.store.has("covers/test-kv.bin")).toBe(true);
    expect(bucket.store.get("covers/test-kv.bin")!.contentType).toBe("image/png");
    expect(kv.store.size).toBe(0);
  });

  it("只有 KV 时读写删都走 KV", async () => {
    const kv = fakeKv();
    bindings.FILES = kv;
    __resetStorageCache();

    expect(storageDriver()).toBe("kv");
    await putObject("covers/test-kv.bin", BYTES, "image/png");

    const written = kv.store.get("covers/test-kv.bin");
    expect(written).toBeTruthy();
    // contentType 放进 metadata，key 后缀仍是各业务模块判断 MIME 的依据
    expect(written!.metadata).toEqual({ contentType: "image/png" });

    const back = await getObject("covers/test-kv.bin");
    expect(back).not.toBeNull();
    expect(Array.from(back!)).toEqual(Array.from(BYTES));

    await deleteObject("covers/test-kv.bin");
    expect(kv.store.has("covers/test-kv.bin")).toBe(false);
    expect(await getObject("covers/test-kv.bin")).toBeNull();
  });

  it("两种 binding 都没有时回退磁盘，并真的落在 UPLOAD_DIR 下", async () => {
    __resetStorageCache();
    expect(storageDriver()).toBe("disk");

    await putObject("covers/test-kv.bin", BYTES, "image/png");
    const back = await getObject("covers/test-kv.bin");
    expect(back).not.toBeNull();
    expect(Array.from(back!)).toEqual(Array.from(BYTES));

    const { existsSync } = await import("node:fs");
    const file = `${process.env.UPLOAD_DIR ?? "./data/uploads"}/covers/test-kv.bin`;
    expect(existsSync(file)).toBe(true);

    await deleteObject("covers/test-kv.bin");
    expect(existsSync(file)).toBe(false);
  });

  it("读不存在的 key 返回 null 而不是抛错", async () => {
    const kv = fakeKv();
    bindings.FILES = kv;
    __resetStorageCache();
    expect(await getObject("covers/nothing-here.bin")).toBeNull();
  });
});
