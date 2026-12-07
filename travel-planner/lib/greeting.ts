/**
 * 侧栏招呼语：只按时间段分三档，不掺日期和天气。
 *
 * 凌晨 0–4 点并入「晚上好」，符合直觉，也避免出现「凌晨好」这种第四种文案。
 */
export function greetingOf(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "上午好";
  if (hour >= 12 && hour < 18) return "下午好";
  return "晚上好";
}
