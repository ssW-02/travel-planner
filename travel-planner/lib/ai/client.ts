import OpenAI from "openai";
import { Errors } from "@/lib/errors";

export type ChatRequest = {
  system: string;
  user: string;
  /** data URL 形式，仅图片识别使用 */
  images?: string[];
  /** 上一次校验失败的原因，用于二次尝试时纠正模型 */
  retryHint?: string;
};

export interface AiClient {
  chat(req: ChatRequest): Promise<string>;
}

export const AI_TIMEOUT_MS = 90000;

export class OpenAiCompatibleClient implements AiClient {
  private client: OpenAI;
  private model: string;

  constructor(opts?: { apiKey?: string; baseURL?: string; model?: string }) {
    const apiKey = opts?.apiKey ?? process.env.AI_API_KEY;
    if (!apiKey) {
      throw Errors.unavailable(
        "尚未配置 AI 密钥，请在 .env 中填写 AI_API_KEY 后重启应用"
      );
    }
    this.client = new OpenAI({
      apiKey,
      baseURL: opts?.baseURL ?? process.env.AI_BASE_URL ?? undefined,
      timeout: AI_TIMEOUT_MS,
      maxRetries: 0,
    });
    this.model = opts?.model ?? process.env.AI_MODEL ?? "gpt-4o-mini";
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
        model: this.model,
        temperature: 0.3,
        messages,
        response_format: { type: "json_object" },
      });
      return res.choices[0]?.message?.content ?? "";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/timeout|ETIMEDOUT|aborted/i.test(msg)) {
        throw Errors.ai("AI 请求超时，请稍后重试");
      }
      if (/401|unauthorized|invalid api key/i.test(msg)) {
        throw Errors.ai("AI 密钥无效，请检查 .env 中的 AI_API_KEY");
      }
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
