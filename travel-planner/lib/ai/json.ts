/**
 * 模型输出的 JSON 解析。
 *
 * 真实世界里模型很少老实输出一段纯 JSON：可能包着 ```json 代码块、
 * 前后带解释文字、带尾随逗号，最常见的是被 max_tokens 截断——
 * 一个括号没闭合，整个结果就作废了。这里的策略是「先严格、再宽松」：
 * 直接 parse 失败后，依次尝试截取外层对象、修掉尾随逗号、补齐/回退未完成的结构。
 */

function stripFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";

  // 优先取代码块里的内容（前后可能还有说明文字）
  const fenced = trimmed.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();

  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();
}

/** 取第一个 { 到最后一个 } 之间；没有 { 就取第一个 [ 到最后一个 ] */
function sliceOuter(text: string): string | null {
  for (const [open, close] of [
    ["{", "}"],
    ["[", "]"],
  ] as const) {
    const start = text.indexOf(open);
    const end = text.lastIndexOf(close);
    if (start >= 0 && end > start) return text.slice(start, end + 1);
  }
  return null;
}

/**
 * 扫描一遍文本：记录未闭合的括号栈、是否停在字符串中间，
 * 以及最后一个「完整结束的结构」的位置，作为截断回退点。
 */
function scan(text: string) {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let lastClosedEnd = -1;
  let lastComma = -1;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" || c === "]") {
      stack.pop();
      lastClosedEnd = i + 1;
    } else if (c === ",") {
      lastComma = i;
    }
  }

  return { stack, inString, lastClosedEnd, lastComma };
}

/** 补齐未闭合的括号，并清掉构造出来的尾随逗号 */
function closeStructures(body: string): string {
  let text = body.trimEnd();

  // 悬空的 "key": 或 "key": 后面什么都没有，无法补值，直接去掉
  text = text.replace(/[,{]\s*"[^"]*"\s*:\s*$/, "");
  text = text.replace(/,\s*$/, "");

  const { stack } = scan(text);
  let out = text;
  for (let i = stack.length - 1; i >= 0; i--) {
    out += stack[i] === "{" ? "}" : "]";
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}

/**
 * 修复被截断的 JSON：
 * 1. 去掉前导说明文字
 * 2. 去掉尾随逗号
 * 3. 如果停在字符串里，回退到最后一个完整结构或逗号
 * 4. 补齐括号
 */
export function repairJson(input: string): string {
  let text = input.trim();
  const brace = text.indexOf("{");
  const bracket = text.indexOf("[");
  const firstStructural = [brace, bracket].filter((n) => n >= 0).sort((a, b) => a - b)[0];
  if (firstStructural !== undefined && firstStructural > 0) {
    text = text.slice(firstStructural);
  }

  text = text.replace(/,\s*([}\]])/g, "$1");

  const { stack, inString, lastClosedEnd, lastComma } = scan(text);
  if (inString) {
    const cut = lastClosedEnd >= 0 ? lastClosedEnd : lastComma >= 0 ? lastComma : text.length;
    return closeStructures(text.slice(0, cut));
  }
  if (stack.length === 0) return text;
  return closeStructures(text);
}

function tryParse(text: string): unknown | undefined {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** 从模型输出中稳健地取出 JSON 对象 */
export function parseJsonLoose(raw: string): unknown {
  const text = stripFence(String(raw ?? ""));
  if (!text) throw new Error("AI 返回内容为空");

  const candidates: string[] = [text];
  const outer = sliceOuter(text);
  if (outer) candidates.push(outer);
  candidates.push(repairJson(text));
  if (outer) candidates.push(repairJson(outer));

  for (const candidate of candidates) {
    const parsed = tryParse(candidate);
    if (parsed !== undefined) return parsed;
  }

  throw new Error("AI 返回的内容不是有效 JSON");
}

/** 解析失败时给用户的说明：区分「被截断」和「格式完全不对」，便于排查 */
export function describeJsonFailure(raw: string): string {
  const text = stripFence(String(raw ?? ""));
  if (!text) return "AI 返回内容为空";
  const { stack, inString } = scan(text);
  if (inString || stack.length > 0) {
    return "AI 输出被截断（内容不完整），已自动重试";
  }
  return "AI 返回的内容不是有效 JSON";
}
