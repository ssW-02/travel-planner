import { route } from "@/lib/api";
import { readEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * AI 连通性自检（仅登录用户可访问）。
 *
 * 线上最难排的一类问题就是「密钥配了但 AI 用不了」，而底层原因（DNS、TLS、
 * 出网被拦、密钥无效、模型名不对）在业务接口里都会被压成一句
 * 「AI 请求失败：Connection error」。这里用**裸 fetch** 直连一次配置的 baseURL，
 * 把状态码、响应体、异常名与 cause 原样返回，一眼能分清是网络还是密钥。
 *
 * 不返回密钥本身，只返回长度，够判断「是不是粘贴时被截断/带空格」。
 */
export async function GET(req: Request) {
  return route(req, async () => {
    const apiKey = readEnv("AI_API_KEY") ?? "";
    const baseURL = (readEnv("AI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = readEnv("AI_MODEL") ?? "gpt-4o-mini";
    const visionModel = readEnv("AI_VISION_MODEL") ?? "";
    const url = `${baseURL}/chat/completions`;

    const startedAt = Date.now();
    let probe: Record<string, unknown>;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 8,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      probe = {
        reachable: true,
        ok: res.ok,
        status: res.status,
        body: (await res.text()).slice(0, 400),
      };
    } catch (e) {
      const err = e as { name?: string; message?: string; cause?: unknown };
      probe = {
        reachable: false,
        errorName: err?.name ?? null,
        errorMessage: err?.message ?? null,
        cause: err?.cause ? String(err.cause) : null,
      };
    }

    return {
      keyConfigured: Boolean(apiKey),
      keyLength: apiKey.length,
      keyHasWhitespace: /\s/.test(apiKey),
      baseURL,
      model,
      visionModel,
      url,
      elapsedMs: Date.now() - startedAt,
      probe,
    };
  });
}
