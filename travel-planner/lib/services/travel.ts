import type { Travel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { currentUserId } from "@/lib/auth/context";
import { Errors } from "@/lib/errors";
import {
  parseOrThrow,
  travelInputSchema,
  travelUpdateSchema,
  type TravelInput,
} from "@/lib/validation";
import { enumerateDates, safeJson, tripDays } from "@/lib/utils";
import { computeCompleteness, computePlanningProgress } from "./progress";

export type TravelDTO = Omit<Travel, "preferences"> & {
  preferences: string[];
  days: number;
};

export function serializeTravel(t: Travel): TravelDTO {
  return {
    ...t,
    preferences: safeJson<string[]>(t.preferences, []),
    days: tripDays(t.startDate, t.endDate),
  };
}

function assertDateOrder(startDate: string, endDate: string) {
  if (endDate < startDate) {
    throw Errors.invalid("结束日期不能早于开始日期");
  }
}

function toDbData(input: Partial<TravelInput>) {
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.destination !== undefined) data.destination = input.destination;
  if (input.startDate !== undefined) data.startDate = input.startDate;
  if (input.endDate !== undefined) data.endDate = input.endDate;
  if (input.travelerCount !== undefined) data.travelerCount = input.travelerCount;
  if (input.budget !== undefined) data.budget = input.budget;
  if (input.budgetType !== undefined) data.budgetType = input.budgetType;
  if (input.preferences !== undefined)
    data.preferences = input.preferences == null ? null : JSON.stringify(input.preferences);
  if (input.travelPace !== undefined) data.travelPace = input.travelPace;
  if (input.specialRequirements !== undefined)
    data.specialRequirements = input.specialRequirements;
  if (input.groupId !== undefined) data.groupId = input.groupId;
  // 封面：null 表示恢复成按目的地自动匹配
  if (input.coverUrl !== undefined) data.coverUrl = input.coverUrl;
  return data;
}

async function assertGroupExists(groupId: string | null | undefined) {
  if (!groupId) return;
  const group = await prisma.travelGroup.findUnique({ where: { id: groupId } });
  if (!group) throw Errors.invalid("分组不存在，可能已被删除");
}

export async function listTravels() {
  const travels = await prisma.travel.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { sources: true, resources: true } },
      // 空行程（项目被删光）不算「有正式行程」
      itineraries: { where: { status: "active", activities: { some: {} } }, select: { id: true } },
    },
  });
  return travels.map((t) => ({
    ...serializeTravel(t),
    sourceCount: t._count.sources,
    resourceCount: t._count.resources,
    hasActiveItinerary: t.itineraries.length > 0,
  }));
}

export async function getTravelOrThrow(id: string) {
  const travel = await prisma.travel.findUnique({ where: { id } });
  if (!travel) throw Errors.notFound("旅行");
  return travel;
}

export async function getTravel(id: string) {
  return serializeTravel(await getTravelOrThrow(id));
}

export async function createTravel(raw: unknown) {
  const input = parseOrThrow(travelInputSchema, raw);
  assertDateOrder(input.startDate, input.endDate);
  await assertGroupExists(input.groupId);
  const travel = await prisma.travel.create({ data: toDbData(input) as never });
  return serializeTravel(travel);
}

/** 可能影响已有行程的字段（PRD 5.1 / 5.8） */
const IMPACT_FIELDS: Array<keyof TravelInput> = [
  "startDate",
  "endDate",
  "destination",
  "travelerCount",
  "preferences",
  "travelPace",
];

export type UpdateResult = {
  travel: TravelDTO;
  impact: {
    changedFields: string[];
    hasActiveItinerary: boolean;
    shouldWarn: boolean;
    message: string | null;
  };
  /** 行程之外仍有需要提示的日期压缩风险 */
  dateRangeChanged: boolean;
};

export async function updateTravel(id: string, raw: unknown): Promise<UpdateResult> {
  const current = await getTravelOrThrow(id);
  const patch = parseOrThrow(travelUpdateSchema, raw);

  const nextStart = patch.startDate ?? current.startDate;
  const nextEnd = patch.endDate ?? current.endDate;
  assertDateOrder(nextStart, nextEnd);
  await assertGroupExists(patch.groupId);

  const changedFields = IMPACT_FIELDS.filter((f) => {
    if (patch[f] === undefined) return false;
    const before = f === "preferences" ? safeJson<string[]>(current.preferences, []) : current[f];
    const after = patch[f];
    if (f === "preferences") {
      return JSON.stringify(before) !== JSON.stringify(after ?? []);
    }
    return before !== after;
  }) as string[];

  const activeCount = await prisma.itinerary.count({
    where: { travelId: id, status: "active" },
  });

  const travel = await prisma.travel.update({
    where: { id },
    data: toDbData(patch) as never,
  });

  const shouldWarn = changedFields.length > 0 && activeCount > 0;
  return {
    travel: serializeTravel(travel),
    impact: {
      changedFields,
      hasActiveItinerary: activeCount > 0,
      shouldWarn,
      message: shouldWarn
        ? "本次修改可能影响当前行程，是否需要重新生成调整建议？"
        : null,
    },
    dateRangeChanged:
      nextStart !== current.startDate || nextEnd !== current.endDate,
  };
}

export async function deleteTravel(id: string) {
  const travel = await getTravelOrThrow(id);
  // 协作者可以编辑行程内容，但删除整份行程是所有者专属；
  // 租户过滤只管「看不看得到」，这里把「能不能删」单独收紧。
  const ownerId = currentUserId();
  if (ownerId && travel.ownerId !== ownerId) {
    throw Errors.forbidden("只有行程创建者可以删除行程");
  }
  await prisma.travel.delete({ where: { id } });
  return { deleted: true };
}

export async function getOverview(travelId: string) {
  const travel = await getTravelOrThrow(travelId);
  const dates = enumerateDates(travel.startDate, travel.endDate);

  const [
    sourceCount,
    doneSourceCount,
    resourceCount,
    wantCount,
    scheduledCount,
    activeItinerary,
    bookings,
  ] = await Promise.all([
    prisma.source.count({ where: { travelId } }),
    prisma.source.count({ where: { travelId, status: "done" } }),
    prisma.resource.count({ where: { travelId } }),
    prisma.resource.count({ where: { travelId, userStatus: "want" } }),
    prisma.resource.count({ where: { travelId, userStatus: "scheduled" } }),
    prisma.itinerary.findFirst({
      where: { travelId, status: "active" },
      include: { activities: true },
    }),
    prisma.booking.findMany({ where: { travelId } }),
  ]);

  const activities = activeItinerary?.activities ?? [];
  const completeness = computeCompleteness(dates, activities, bookings);
  const hasActive = activities.length > 0;

  const byDate = new Map<string, typeof activities>();
  for (const a of activities) {
    const list = byDate.get(a.travelDate) ?? [];
    list.push(a);
    byDate.set(a.travelDate, list);
  }
  const completedDays = [...byDate.values()].filter(
    (list) => list.length > 0 && list.every((a) => a.status === "done")
  ).length;

  const planning = computePlanningProgress({
    doneSourceCount,
    resourceCount,
    hasActiveItinerary: hasActive,
  });

  const unscheduledWants = await prisma.resource.count({
    where: {
      travelId,
      userStatus: "want",
      activities: { none: {} },
    },
  });

  return {
    travel: serializeTravel(travel),
    stats: {
      sourceCount,
      resourceCount,
      wantCount,
      scheduledCount,
      completedDays,
      totalDays: dates.length,
      unscheduledWants,
    },
    planning,
    completeness,
    hasActiveItinerary: hasActive,
    activeItineraryId: activeItinerary?.id ?? null,
  };
}
