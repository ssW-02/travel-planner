import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";

export type FetchOutcome =
  | { ok: true; title: string; text: string }
  | { ok: false; error: string };

export const MIN_ARTICLE_LENGTH = 80;
export const FETCH_TIMEOUT_MS = 15000;

/**
 * 抓取网页正文。
 * 失败时绝不返回「成功但内容为空」——PRD 5.3 明确禁止把抓取失败伪装成已识别的资料。
 */
export async function fetchArticle(
  url: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<FetchOutcome> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: "链接格式不正确，请检查是否包含 http:// 或 https://" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "仅支持 http 或 https 链接" };
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? FETCH_TIMEOUT_MS);

  let html: string;
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) {
      return { ok: false, error: `目标网页返回 ${res.status}，无法自动读取` };
    }
    html = await res.text();
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    return {
      ok: false,
      error: aborted ? "读取网页超时，请稍后重试或改用截图" : "无法访问该网页，请检查网络或链接",
    };
  } finally {
    clearTimeout(timer);
  }

  try {
    // linkedom 是纯 JS 的 DOM 实现，能在 Workers 上跑；jsdom 依赖 node:vm 等内置模块，不行。
    const { document } = parseHTML(html);
    // Readability 靠 documentURI 解析相对链接，linkedom 不会按来源 URL 自动填
    Object.defineProperty(document, "documentURI", { value: url, configurable: true });
    const article = new Readability(document as unknown as Document).parse();
    const text = (article?.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
    const title = (article?.title || document.title || parsed.hostname).trim();

    if (text.length < MIN_ARTICLE_LENGTH) {
      return {
        ok: false,
        error: "未能从该网页提取到有效正文，可能是动态加载或需要登录",
      };
    }
    return { ok: true, title, text };
  } catch {
    return { ok: false, error: "解析网页内容失败，请改用截图或手动粘贴" };
  }
}
