/** 从模型输出中稳健地取出 JSON 对象 */
export function parseJsonLoose(raw: string): unknown {
  const text = (raw ?? "").trim();
  if (!text) throw new Error("AI 返回内容为空");

  const unfenced = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(unfenced);
  } catch {
    // 继续尝试截取第一个 { 到最后一个 }
  }

  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(unfenced.slice(start, end + 1));
    } catch {
      // fallthrough
    }
  }
  throw new Error("AI 返回的内容不是有效 JSON");
}
