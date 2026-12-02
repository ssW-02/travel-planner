// 日期与时间工具
// 铁律：旅行日期是「日历日期」，全程用 "YYYY-MM-DD" 字符串，禁止用本地时区 Date 做日期运算，
// 否则会出现「第 3 天跑到第 2 天」这类极难排查的问题。

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidDate(s: string | null | undefined): boolean {
  if (!s || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTime(s: string | null | undefined): boolean {
  return !!s && TIME_RE.test(s);
}

function toUTC(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, n: number): string {
  const d = toUTC(date);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

/** b - a，返回天数差 */
export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / 86400000);
}

/** 含首尾的天数 */
export function tripDays(start: string, end: string): number {
  return diffDays(start, end) + 1;
}

export function enumerateDates(start: string, end: string): string[] {
  const total = tripDays(start, end);
  if (total <= 0) return [];
  const out: string[] = [];
  for (let i = 0; i < total; i++) out.push(addDays(start, i));
  return out;
}

/** "2026-04-01" → "4月1日" */
export function formatDateCN(date: string, withYear = false): string {
  const [y, m, d] = date.split("-").map(Number);
  return withYear ? `${y}年${m}月${d}日` : `${m}月${d}日`;
}

export function formatDateRange(start: string, end: string): string {
  if (!isValidDate(start) || !isValidDate(end)) return "";
  return `${formatDateCN(start, true)} — ${formatDateCN(end, true)}`;
}

export function weekdayCN(date: string): string {
  const idx = toUTC(date).getUTCDay();
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][idx];
}

export function timeToMinutes(t: string | null | undefined): number | null {
  if (!isValidTime(t)) return null;
  const [h, m] = (t as string).split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(total: number): string {
  const m = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}分钟`;
  if (m === 0) return `${h}小时`;
  return `${h}小时${m}分`;
}

/** 名称归一化：去空白、标点、全角转半角、转小写。用于去重比对。 */
export function normalizeName(name: string): string {
  const half = name.replace(/[\uFF01-\uFF5E]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0)
  );
  return half
    .toLowerCase()
    .replace(/[\s\u3000]+/g, "")
    .replace(/[()（）\[\]【】「」『』、，,。.·・:：;；!！?？'"“”‘’\-—_/\\|]/g, "");
}

export function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
