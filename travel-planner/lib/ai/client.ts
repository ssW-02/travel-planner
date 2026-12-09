import OpenAI from "openai";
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
  if (/timeout|ETIMEDOUT|aborted|ECONNRESET/i.test(message)) {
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

export class OpenAiCompatibleClient implements AiClient {
  private client: OpenAI;
  private model: string;

  constructor(opts?: { apiKey?: string; baseURL?: string; model?: string }) {
    const apiKey = opts?.apiKey ?? readEnv("AI_API_KEY");
    if (!apiKey) {
      throw Errors.unavailable(
        "尚未配置 AI 密钥，请在 .env 中填写 AI_API_KEY 后重启应用"
      );
    }
    this.client = new OpenAI({
      apiKey,
      baseURL: opts?.baseURL ?? readEnv("AI_BASE_URL") ?? undefined,
      timeout: AI_TIMEOUT_MS,
      maxRetries: 0,
    });
    this.model = opts?.model ?? readEnv("AI_MODEL") ?? "gpt-4o-mini";
  }

  async chat(req: ChatRequest): Promise<string> {
    const userContent: OpenAI.Chat.ChatCompletionContentPart[] = [
      { type: "text", text: req.user },
    ];
    for (const img of req.images ?? []) {
      userContent.push({ type: "image_url", image_url: { url: img } });
    }

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: "system", content: req.system },
      {
        role: "user",
        content:
          req.images && req.images.length > 0 ? userContent : req.user,
      },
    ];

    if (req.retryHint) {
      messages.push({
        role: "user",
        content: `上一次的回答未能通过格式校验，原因：${req.retryHint}。请只输出符合要求的 JSON，不要包含任何解释文字或代码块标记。`,
      });
    }

    try {
      const res = await this.client.chat.completions.create({
        model: req.model ?? this.model,
        temperature: 0.2,
        max_tokens: req.maxTokens ?? AI_MAX_TOKENS,
        messages,
        response_format: { type: "json_object" },
      });
      return res.choices[0]?.message?.content ?? "";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const friendly = describeAiFailure(msg);
      if (friendly) throw Errors.ai(friendly);
      throw Errors.ai(`AI 请求失败：${msg.slice(0, 200)}`);
    }
  }
}

let cached: AiClient | null = null;

export function getDefaultClient(): AiClient {
  if (!cached) cached = new OpenAiCompatibleClient();
  return cached;
}

export function setDefaultClient(client: AiClient | null) {
  cached = client;
}
