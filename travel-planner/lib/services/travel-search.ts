import { Errors } from "@/lib/errors";
import { assertQueryDate, matchTravels, type TravelQuery } from "@/lib/travel-search";
import type { TravelSearchHit, TravelSearchResult } from "@/lib/types";
import { listTravels } from "./travel";

/**
 * 校验并归一化查询参数。
 * 非法日期/人数直接报中文错误——搜索框里写错了，应该当场告诉用户，
 * 而不是悄悄当成「没有条件」返回全部旅行。
 */
export function parseTravelQuery(raw: {
  destination?: unknown;
  date?: unknown;
  travelers?: unknown;
}): TravelQuery & { destination: string; date: string | null; travelers: number | null } {
  const destination = typeof raw.destination === "string" ? raw.destination.trim() : "";
  const dateRaw = typeof raw.date === "string" ? raw.date.trim() : "";

  try {
    assertQueryDate(dateRaw || null);
  } catch (e) {
    throw Errors.invalid(e instanceof Error ? e.message : "日期格式不正确");
  }

  let travelers: number | null = null;
  const travellersRaw = raw.travelers;
  if (travellersRaw !== undefined && travellersRaw !== null && `${travellersRaw}`.trim() !== "") {
    const n = Number(travellersRaw);
    if (!Number.isInteger(n) || n < 1) {
      throw Errors.invalid("旅行人数应为大于 0 的整数");
    }
    travelers = n;
  }

  return { destination, date: dateRaw || null, travelers };
}

/** 按「地点 / 日期 / 人数」筛旅行计划；条件之间是「并且」的关系 */
export async function searchTravels(raw: {
  destination?: unknown;
  date?: unknown;
  travelers?: unknown;
}): Promise<TravelSearchResult> {
  const query = parseTravelQuery(raw);
  const all = await listTravels();
  const travels = matchTravels(all, query).map((t) => ({
    id: t.id,
    name: t.name,
    destination: t.destination,
    startDate: t.startDate,
    endDate: t.endDate,
    travelerCount: t.travelerCount,
    coverUrl: t.coverUrl ?? null,
    hasActiveItinerary: t.hasActiveItinerary,
  }));

  return { travels, total: travels.length, query };
}
