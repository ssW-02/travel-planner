/**
 * 落地页搜索：按地点 / 日期 / 人数找旅行计划。
 *
 * 纯函数，不碰数据库：匹配规则单独可测，接口只负责取数和校验。
 * 三个条件都是「有才算」，全空就是全部旅行。
 */

import { isValidDate } from "@/lib/utils";

export type SearchableTravel = {
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelerCount: number;
};

export type TravelQuery = {
  /** 地点关键词，可以是「京都」「日本 京都」这种多词 */
  destination?: string | null;
  /** 想出发/在途的日期 "YYYY-MM-DD"，落在行程区间内即命中 */
  date?: string | null;
  /** 同行人数，精确匹配 */
  travelers?: number | null;
};

/** 把关键词拆成小写的词：中英文标点、空白都算分隔符 */
export function queryTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .toLowerCase()
    .split(/[\s,，、/|;；]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** 日期格式不对时直接报中文错误，避免静默忽略后返回全部结果 */
export function assertQueryDate(date: string | null | undefined): void {
  if (!date) return;
  if (!isValidDate(date)) throw new Error("日期格式应为 YYYY-MM-DD，且必须是真实存在的日期");
}

/**
 * 单条旅行是否命中查询。
 * - 地点：每个词都要出现在「旅行名称 + 目的地」里（"日本 京都" 能命中「日本·京都」）
 * - 日期：闭区间，首尾两天都算
 * - 人数：精确相等
 */
export function matchesTravel(t: SearchableTravel, q: TravelQuery): boolean {
  const tokens = queryTokens(q.destination);
  if (tokens.length > 0) {
    const haystack = `${t.name} ${t.destination}`.toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) return false;
  }

  if (q.date && isValidDate(q.date)) {
    if (q.date < t.startDate || q.date > t.endDate) return false;
  }

  if (q.travelers != null && q.travelers > 0) {
    if (t.travelerCount !== q.travelers) return false;
  }

  return true;
}

/** 保持传入顺序（列表本身按最近更新排好），只做过滤 */
export function matchTravels<T extends SearchableTravel>(travels: T[], q: TravelQuery): T[] {
  return travels.filter((t) => matchesTravel(t, q));
}
