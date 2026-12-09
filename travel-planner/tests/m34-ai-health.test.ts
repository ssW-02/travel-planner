import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as healthRoute from "@/app/api/ai/health/route";
import { cookieFor, createTestUser, resetDb } from "./helpers";

const ENV_KEYS = ["AI_API_KEY", "AI_BASE_URL", "AI_MODEL", "AI_VISION_MODEL"] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

async function authCookie(): Promise<string> {
  const { user } = await createTestUser({ username: "ai-health" });
  return cookieFor(user.id);
}

function get(cookie: string) {
  return new Request("http://localhost/api/ai/health", { headers: { cookie } });
}

async function body(res: Response) {
  return (await res.json()) as { ok: boolean; data?: any };
}

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key] as string;
  }
});

describe("AI 连通性自检", () => {
  it("密钥生效时报告可达与状态码，且不回传密钥本身", async () => {
    const cookie = await authCookie();
    process.env.AI_API_KEY = "sk-test-key";
    process.env.AI_BASE_URL = "https://example.invalid/v4/";
    process.env.AI_MODEL = "glm-4-flash";

    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await healthRoute.GET(get(cookie));
    const json = await body(res);
    expect(res.status).toBe(200);
    expect(json.data.keyConfigured).toBe(true);
    expect(json.data.keyLength).toBe("sk-test-key".length);
    expect(json.data.url).toBe("https://example.invalid/v4/chat/completions");
    expect(json.data.probe).toMatchObject({ reachable: true, ok: true, status: 200 });
    expect(JSON.stringify(json)).not.toContain("sk-test-key");
  });

  it("fetch 抛错时把异常名与 cause 带出来", async () => {
    const cookie = await authCookie();
    process.env.AI_API_KEY = "sk-test-key";

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const err = new TypeError("fetch failed");
        (err as { cause?: unknown }).cause = new Error("getaddrinfo ENOTFOUND");
        throw err;
      })
    );

    const res = await healthRoute.GET(get(cookie));
    const json = await body(res);
    expect(json.data.probe).toMatchObject({
      reachable: false,
      errorName: "TypeError",
      errorMessage: "fetch failed",
    });
    expect(String(json.data.probe.cause)).toContain("ENOTFOUND");
  });

  it("未登录不能调用", async () => {
    const res = await healthRoute.GET(new Request("http://localhost/api/ai/health"));
    expect(res.status).toBe(401);
  });
});
