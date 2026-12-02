// 双维度进度计算（PRD 5.2）
// 规划进度与行程完整度是两个独立维度，不能混为一谈。

export type PlanningStage = {
  key: "sources" | "resources" | "itinerary";
  label: string;
  done: boolean;
};

export type PlanningProgress = {
  percent: number;
  stages: PlanningStage[];
  currentLabel: string;
};

export function computePlanningProgress(input: {
  doneSourceCount: number;
  resourceCount: number;
  hasActiveItinerary: boolean;
}): PlanningProgress {
  const stages: PlanningStage[] = [
    { key: "sources", label: "资料收集", done: input.doneSourceCount > 0 },
    { key: "resources", label: "资源整理", done: input.resourceCount > 0 },
    { key: "itinerary", label: "行程生成", done: input.hasActiveItinerary },
  ];
  const doneCount = stages.filter((s) => s.done).length;
  const percent = Math.round((doneCount / stages.length) * 100);
  const firstUndone = stages.find((s) => !s.done);
  return {
    percent,
    stages,
    currentLabel: firstUndone ? `待完成：${firstUndone.label}` : "已生成正式行程",
  };
}

export type DayCompleteness = {
  date: string;
  hasActivities: boolean;
  pendingCount: number;
  hasLodging: boolean;
  score: number; // 0-100
};

export type Completeness = {
  overall: number;
  days: DayCompleteness[];
  totalDays: number;
  emptyDays: string[];
  pendingCount: number;
};

type ActivityLike = { travelDate: string; status: string };
type BookingLike = {
  recordType: string;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  departureTime?: string | null;
  arrivalTime?: string | null;
};

/** 住宿覆盖某天：入住日 <= date < 退房日；退房日当天不计住宿 */
function hotelCovers(b: BookingLike, date: string): boolean {
  if (b.recordType !== "hotel" || !b.checkInDate) return false;
  if (date < b.checkInDate) return false;
  if (b.checkOutDate && date >= b.checkOutDate) return false;
  return true;
}

function transportOn(b: BookingLike, date: string): boolean {
  if (b.recordType !== "transport") return false;
  const dep = b.departureTime?.slice(0, 10);
  const arr = b.arrivalTime?.slice(0, 10);
  return dep === date || arr === date;
}

/**
 * 单日得分：有安排 40 + 当日存在项目且全部非待确认 30 + 当日有住宿或交通 30。
 * 「无待确认」只有在当天确实有安排时才计分——空白天不应因此拿分。
 */
export function computeCompleteness(
  dates: string[],
  activities: ActivityLike[],
  bookings: BookingLike[]
): Completeness {
  if (dates.length === 0) {
    return { overall: 0, days: [], totalDays: 0, emptyDays: [], pendingCount: 0 };
  }

  const byDate = new Map<string, ActivityLike[]>();
  for (const a of activities) {
    const list = byDate.get(a.travelDate) ?? [];
    list.push(a);
    byDate.set(a.travelDate, list);
  }

  const pendingCount = activities.filter((a) => a.status === "pending").length;
  const emptyDays: string[] = [];

  const days: DayCompleteness[] = dates.map((date) => {
    const list = byDate.get(date) ?? [];
    const hasActivities = list.length > 0;
    const dayPending = list.filter((a) => a.status === "pending").length;
    const hasLodging = bookings.some((b) => hotelCovers(b, date) || transportOn(b, date));

    let score = 0;
    if (hasActivities) score += 40;
    if (hasActivities && dayPending === 0) score += 30;
    if (hasLodging) score += 30;
    if (!hasActivities) emptyDays.push(date);

    return { date, hasActivities, pendingCount: dayPending, hasLodging, score };
  });

  const overall = Math.round(days.reduce((s, d) => s + d.score, 0) / days.length);
  return { overall, days, totalDays: dates.length, emptyDays, pendingCount };
}
