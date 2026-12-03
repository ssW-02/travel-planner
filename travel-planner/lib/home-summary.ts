/**
 * 首页汇总口径。
 *
 * 「旅行总数 / 已有行程 / 待规划」这三个数在不同视角下含义不同：
 * 看全部旅行时是全局汇总，看某个分组时必须是该分组的汇总。
 * 统一走这个函数，避免两处各算一遍算出不一样的数。
 */
export type TravelSummary = {
  total: number;
  planned: number;
  pending: number;
};

/** 「未分组」在左侧导航里的伪 id */
export const UNGROUPED_GROUP_ID = "__ungrouped__";

/**
 * 当前视角下的旅行集合。
 * null = 全部旅行；具体 id = 该分组；UNGROUPED_GROUP_ID = 还没归组的。
 */
export function filterTravelsForGroup<T extends { groupId: string | null }>(
  travels: T[],
  selectedGroupId: string | null
): T[] {
  if (selectedGroupId === null) return travels;
  if (selectedGroupId === UNGROUPED_GROUP_ID) return travels.filter((t) => !t.groupId);
  return travels.filter((t) => t.groupId === selectedGroupId);
}

export function summarizeTravels(items: Array<{ hasActiveItinerary?: boolean }>): TravelSummary {
  const total = items.length;
  const planned = items.filter((t) => t.hasActiveItinerary === true).length;
  return { total, planned, pending: total - planned };
}
