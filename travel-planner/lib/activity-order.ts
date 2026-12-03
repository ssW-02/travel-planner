import { timeToMinutes } from "@/lib/utils";

/**
 * 每日行程的排序口径。
 *
 * 用户把「开始/结束时间」填上之后，列表必须按时间先后走，
 * 否则会出现「上午 10 点的排在 9 点后面」这种明显不对的顺序。
 * 没有填时间的项目排在当天末尾，彼此之间沿用拖拽得到的 sortOrder，
 * 这样既满足「按时间自动排」，又不至于让没排时间的项目乱跳。
 */
export type OrderableActivity = {
  id: string;
  startTime: string | null;
  endTime: string | null;
  sortOrder: number;
};

export function orderDayActivities<T extends OrderableActivity>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const as = timeToMinutes(a.startTime);
    const bs = timeToMinutes(b.startTime);

    // 两边都有开始时间：先比开始，再比结束，最后用 sortOrder / id 兜底保证稳定
    if (as != null && bs != null) {
      if (as !== bs) return as - bs;
      const ae = timeToMinutes(a.endTime);
      const be = timeToMinutes(b.endTime);
      if (ae != null && be != null && ae !== be) return ae - be;
      if (ae != null && be == null) return -1;
      if (ae == null && be != null) return 1;
      return a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);
    }

    // 只有一边有开始时间：有时间的排前面
    if (as != null) return -1;
    if (bs != null) return 1;

    // 都没时间：保持手动顺序
    return a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);
  });
}

/** 跨天也要稳定：先按日期，再按当天的排序口径 */
export function sortActivitiesByDateThenTime<
  T extends OrderableActivity & { travelDate: string },
>(list: T[]): T[] {
  const dates = [...new Set(list.map((a) => a.travelDate))].sort();
  return dates.flatMap((date) => orderDayActivities(list.filter((a) => a.travelDate === date)));
}

/** 一天里只要有一个项目填了开始时间，就说明这一天是按时间排的 */
export function isTimeOrderedDay(list: Array<{ startTime: string | null }>): boolean {
  return list.some((a) => timeToMinutes(a.startTime) != null);
}
