import { afterEach, describe, expect, it } from "vitest";

import { readEnv } from "@/lib/env";

const ORIGINAL = process.env.AI_API_KEY;

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.AI_API_KEY;
  else process.env.AI_API_KEY = ORIGINAL;
});

describe("readEnv", () => {
  it("优先读 process.env", () => {
    process.env.AI_API_KEY = "sk-from-process";
    expect(readEnv("AI_API_KEY")).toBe("sk-from-process");
  });

  it("读不到时返回 undefined，而不是抛错", () => {
    // 本地/测试环境没有 Workers 请求上下文，getCloudflareContext 会抛，必须被吞掉
    delete process.env.AI_API_KEY;
    expect(() => readEnv("AI_API_KEY")).not.toThrow();
    expect(readEnv("AI_API_KEY")).toBeUndefined();
  });

  it("空字符串等同未配置（避免把空串当成有效密钥）", () => {
    process.env.AI_API_KEY = "";
    expect(readEnv("AI_API_KEY")).toBeUndefined();
  });
});
