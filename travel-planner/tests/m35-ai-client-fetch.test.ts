import { afterEach, describe, expect, it, vi } from "vitest";

import { OpenAiCompatibleClient } from "@/lib/ai/client";

const saved = {
  AI_API_KEY: process.env.AI_API_KEY,
  AI_BASE_URL: process.env.AI_BASE_URL,
  AI_MODEL: process.env.AI_MODEL,
};

function restore() {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function client() {
  process.env.AI_API_KEY = "sk-test";
  process.env.AI_BASE_URL = "https://api.example.com/v4/";
  process.env.AI_MODEL = "glm-4-flash";
  return new OpenAiCompatibleClient();
}

afterEach(() => {
  vi.unstubAllGlobals();
  restore();
});

describe("AI 客户端直接走 fetch", () => {
  it("正常返回时取出 choices[0].message.content，并请求到正确地址", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":1}' } }] }), {
          status: 200,
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const out = await client().chat({ system: "s", user: "u" });
    expect(out).toBe('{"ok":1}');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example.com/v4/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    expect(JSON.parse(String(init.body)).model).toBe("glm-4-flash");
  });

  it("401 翻译成「密钥无效」，而不是一句 Connection error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"error":{"message":"身份验证失败"}}', { status: 401 }))
    );
    await expect(client().chat({ system: "s", user: "u" })).rejects.toThrow(/AI 密钥无效/);
  });

  it("服务端不支持 json_object 时自动退回普通模式重试一次", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"error":{"message":"response_format is not supported"}}', { status: 400 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(client().chat({ system: "s", user: "u" })).resolves.toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(second.response_format).toBeUndefined();
  });

  it("网络层失败时把 cause 带进错误信息", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const err = new TypeError("fetch failed");
        (err as { cause?: unknown }).cause = new Error("ECONNRESET");
        throw err;
      })
    );
    await expect(client().chat({ system: "s", user: "u" })).rejects.toThrow(/连不上 AI 服务/);
  });

  it("带图片时组装成多模态 content 数组", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await client().chat({ system: "s", user: "u", images: ["data:image/png;base64,AAA"] });
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(Array.isArray(body.messages[1].content)).toBe(true);
    expect(body.messages[1].content[1]).toEqual({
      type: "image_url",
      image_url: { url: "data:image/png;base64,AAA" },
    });
  });
});

describe("AI 客户端对 max_tokens 上限的兜底", () => {
  it("400 提示「限制数值范围[1,1024]」时按上限重试一次", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          '{"error":{"code":"1210","message":"max_tokens参数非法：限制数值范围[1,1024]"}}',
          { status: 400 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(client().chat({ system: "s", user: "u", maxTokens: 6000 })).resolves.toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(retry.max_tokens).toBe(1024);
  });

  it("与 max_tokens 无关的 400 不重试，直接把原因透出来", async () => {
    const fetchMock = vi.fn(
      async () => new Response('{"error":{"message":"model not found"}}', { status: 400 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(client().chat({ system: "s", user: "u" })).rejects.toThrow(/model not found/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
