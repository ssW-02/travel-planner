import { readEnv } from "@/lib/env";
import { Errors } from "@/lib/errors";

export type ChatRequest = {
  system: string;
  user: string;
  /** data URL 形式，仅图片识别使用 */
  images?: string[];
  /** 上一次校验失败的原因，用于二次尝试时纠正模型 */
  retryHint?: string;
  /**
   * 本次请求临时指定的模型，不传则用 AI_MODEL。
   * 图片识别必须走多模态模型，而文本模型和服务通常共用同一个 baseURL/Key，
   * 所以只能在请求级别覆盖，不能靠换客户端。
   */
  model?: string;
  /**
   * 单次输出上限。默认值偏小会让长行程被截断，
   * 表现就是「AI 输出无效 JSON」和「三天只生成一天」。
   */
  maxTokens?: number;
};

export interface AiClient {
  chat(req: ChatRequest): Promise<string>;
}

export const AI_TIMEOUT_MS = 90000;
/** 默认输出上限：够写满 7 天行程，又不至于让模型慢到不可用 */
export const AI_MAX_TOKENS = Number(readEnv("AI_MAX_TOKENS") ?? 6000);

/**
 * 把各家服务商的原始报错翻译成用户能看懂的提示。
 * 各家错误文案差异很大，但都会带上状态码或固定关键词，按关键词匹配足够。
 */
export function describeAiFailure(message: string): string | null {
  // 连接层的问题单独一档：以前 ECONNRESET 被并进「超时」，用户会白等重试
  if (/ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|connection error|fetch failed/i.test(message)) {
    return "连不上 AI 服务，请检查网络与 AI_BASE_URL";
  }
  if (/timeout|ETIMEDOUT|aborted|TimeoutError/i.test(message)) {
    return "AI 请求超时，请稍后重试";
  }
  if (/401|unauthorized|invalid api key|认证失败/i.test(message)) {
    return "AI 密钥无效，请检查 .env 中的 AI_API_KEY";
  }
  if (/402|insufficient[ _]?balance|余额不足|quota exceeded/i.test(message)) {
    return "AI 账户余额不足，请充值或更换有免费额度的模型";
  }
  if (/429|rate limit|too many requests|访问量过大|请求过于频繁/i.test(message)) {
    return "模型服务当前繁忙（限流），请稍后重试";
  }
  return null;
}

/**
 * 直接用 fetch 打 /chat/completions，不依赖 openai SDK。
 *
 * 起因：SDK 4.77 在 workerd 里报
 * `Connection error.（TypeError: Cannot read properties of null (reading 'has')）`，
 * 把真实原因全盖住了；而同一份配置用裸 fetch 打过去是 200。
 * 这里只用到 chat.completions 一个接口，自己发请求反而更可控：
 * 状态码、响应体、异常 cause 都能原样带进错误信息。
 */
export class OpenAiCompatibleClient implements AiClient {
  private apiKey: string;
  private baseURL: string;
  private model: string;

  constructor(opts?: { apiKey?: string; baseURL?: string; model?: string }) {
    const apiKey = opts?.apiKey ?? readEnv("AI_API_KEY");
    if (!apiKey) {
      throw Errors.unavailable(
        "尚未配置 AI 密钥，请在 .env 中填写 AI_API_KEY 后重启应用"
      );
    }
    this.apiKey = apiKey;
    this.baseURL = (
      opts?.baseURL ??
      readEnv("AI_BASE_URL") ??
      "https://api.openai.com/v1"
    ).replace(/\/+$/, "");
    this.model = opts?.model ?? readEnv("AI_MODEL") ?? "gpt-4o-mini";
  }

  private async post(body: Record<string, unknown>): Promise<{ status: number; text: string }> {
    let res: Response;
    try {
      res = await fetch(`${this.baseURL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // 真正的原因在 cause 里（DNS、证书、连接被重置），不带出来就没法排
      const cause = (e as { cause?: unknown })?.cause;
      const detail = cause ? `${msg}（${String(cause).slice(0, 160)}）` : msg;
      const friendly = describeAiFailure(detail);
      if (friendly) throw Errors.ai(friendly);
      throw Errors.ai(`AI 请求失败：${detail.slice(0, 300)}`);
    }
    return { status: res.status, text: await res.text() };
  }

  async chat(req: ChatRequest): Promise<string> {
    const messages: Array<{ role: string; content: unknown }> = [
      { role: "system", content: req.system },
    ];

    if (req.images && req.images.length > 0) {
      const parts: Array<Record<string, unknown>> = [{ type: "text", text: req.user }];
      for (const img of req.images) {
        parts.push({ type: "image_url", image_url: { url: img } });
      }
      messages.push({ role: "user", content: parts });
    } else {
      messages.push({ role: "user", content: req.user });
    }

    if (req.retryHint) {
      messages.push({
        role: "user",
        content: `上一次的回答未能通过格式校验，原因：${req.retryHint}。请只输出符合要求的 JSON，不要包含任何解释文字或代码块标记。`,
      });
    }

    const payload: Record<string, unknown> = {
      model: req.model ?? this.model,
      temperature: 0.2,
      max_tokens: req.maxTokens ?? AI_MAX_TOKENS,
      messages,
      response_format: { type: "json_object" },
    };

    let out = await this.post(payload);
    // 不是所有兼容服务都支持 json_object，被拒时退回普通模式再试一次
    if (out.status === 400 && /response_format|json_object/i.test(out.text)) {
      delete payload.response_format;
      out = await this.post(payload);
    }
    // 各家模型对 max_tokens 的上限不同（如 glm-4v-flash 只到 1024），
    // 报错里会写「限制数值范围[1,1024]」，照着它降一次再试，别让用户看到 400
    if (out.status === 400) {
      const cap = /max_tokens[^\[]*\[\s*1\s*,\s*(\d+)\s*\]/i.exec(out.text);
      if (cap) {
        payload.max_tokens = Number(cap[1]);
        out = await this.post(payload);
      }
    }

    if (out.status < 200 || out.status >= 300) {
      const detail = `HTTP ${out.status} ${out.text.slice(0, 200)}`;
      const friendly = describeAiFailure(detail);
      if (friendly) throw Errors.ai(friendly);
      throw Errors.ai(`AI 请求失败：${detail.slice(0, 300)}`);
    }

    try {
      const data = JSON.parse(out.text) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content === "string") return content;
      throw new Error(data.error?.message ?? "响应里没有 choices[0].message.content");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw Errors.ai(`AI 返回无法解析：${msg.slice(0, 200)}`);
    }
  }
}

let cached: AiClient | null = null;
let cachedKey: string | null = null;

/**
 * 按「密钥 + 地址」缓存客户端：改了控制台里的 Secret 之后，
 * 同一个 isolate 里不会再拿着旧密钥继续报错。
 */
export function getDefaultClient(): AiClient {
  const key = `${readEnv("AI_API_KEY") ?? ""}@${readEnv("AI_BASE_URL") ?? ""}`;
  if (!cached || cachedKey !== key) {
    cached = new OpenAiCompatibleClient();
    cachedKey = key;
  }
  return cached;
}

export function setDefaultClient(client: AiClient | null) {
  cached = client;
}
