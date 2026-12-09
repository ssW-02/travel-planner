import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import {
  enumerateDates,
  minutesToTime,
  overlaps,
  timeToMinutes,
} from "@/lib/utils";
import { parseOrThrow, activityInputSchema } from "@/lib/validation";
import { orderDayActivities, sortActivitiesByDateThenTime } from "@/lib/activity-order";
import {
  hasAnyStartTime,
  planRetimeByOrder,
  type RetimedSlot,
} from "@/lib/activity-retime";
import { getTravelOrThrow } from "./travel";
import { runInTx } from "@/lib/db/tx";

export async function getActiveItinerary(travelId: string) {
  const itinerary = await prisma.itinerary.findFirst({
    where: { travelId, status: "active" },
    include: { activities: true },
  });
  if (!itinerary) return null;
  return { ...itinerary, activities: sortActivitiesByDateThenTime(itinerary.activities) };
}

/**
 * 「有正式行程」的口径 = 有条目。
 *
 * 用户把项目全删光后，行程记录还在（里面还要能继续加项目），
 * 但对用户来说这已经不是一份行程了；各处状态都必须按这个口径判断，
 * 否则会出现「行程页空了，AI 页还说已有正式行程」。
 */
export function hasPlannedContent(
  itinerary: { activities: unknown[] } | null | undefined
): boolean {
  return !!itinerary && itinerary.activities.length > 0;
}

export async function listItineraries(travelId: string) {
  await getTravelOrThrow(travelId);
  return prisma.itinerary.findMany({
    where: { travelId },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: { _count: { select: { activities: true } } },
  });
}

export async function createItinerary(
  travelId: string,
  input: { name?: string; description?: string | null }
) {
  await getTravelOrThrow(travelId);
  return prisma.itinerary.create({
    data: {
      travelId,
      name: input.name?.trim() || "手动创建的行程",
      description: input.description ?? null,
      status: "draft",
    },
  });
}

/** 设为正式行程，同时归档其他正式行程（保证同一旅行只有一个 active） */
export async function activateItinerary(id: string) {
  const itinerary = await prisma.itinerary.findUnique({ where: { id } });
  if (!itinerary) throw Errors.notFound("行程");

  return runInTx(async (tx) => {
    await tx.itinerary.updateMany({
      where: { travelId: itinerary.travelId, status: "active", id: { not: id } },
      data: { status: "archived" },
    });
    return tx.itinerary.update({ where: { id }, data: { status: "active" } });
  });
}

export async function getItineraryOrThrow(id: string) {
  const itinerary = await prisma.itinerary.findUnique({
    where: { id },
    include: { activities: true, travel: true },
  });
  if (!itinerary) throw Errors.notFound("行程");
  return { ...itinerary, activities: sortActivitiesByDateThenTime(itinerary.activities) };
}

export type DayWarning = {
  kind: "empty_day" | "overlap" | "time_mismatch" | "pending" | "unscheduled_want";
  severity: "info" | "warn";
  date?: string;
  message: string;
};

type WarnActivity = {
  id: string;
  title: string;
  travelDate: string;
  startTime: string | null;
  endTime: string | null;
  duration: number | null;
  status: string;
};

/** 行程完整性提醒（PRD 5.6）纯函数，便于测试 */
export function computeDayWarnings(
  dates: string[],
  activities: WarnActivity[],
  unscheduledWantCount = 0
): DayWarning[] {
  const warnings: DayWarning[] = [];
  const byDate = new Map<string, WarnActivity[]>();
  for (const a of activities) {
    const list = byDate.get(a.travelDate) ?? [];
    list.push(a);
    byDate.set(a.travelDate, list);
  }

  for (const date of dates) {
    const list = byDate.get(date) ?? [];
    if (list.length === 0) {
      warnings.push({
        kind: "empty_day",
        severity: "warn",
        date,
        message: `${date} 还没有任何安排`,
      });
      continue;
    }

    const timed = list
      .map((a) => ({
        a,
        start: timeToMinutes(a.startTime),
        end: timeToMinutes(a.endTime),
      }))
      .filter((x) => x.start != null && x.end != null) as Array<{
      a: WarnActivity;
      start: number;
      end: number;
    }>;

    for (let i = 0; i < timed.length; i++) {
      for (let j = i + 1; j < timed.length; j++) {
        if (overlaps(timed[i].start, timed[i].end, timed[j].start, timed[j].end)) {
          warnings.push({
            kind: "overlap",
            severity: "warn",
            date,
            message: `${date} 的「${timed[i].a.title}」与「${timed[j].a.title}」时间重叠`,
          });
        }
      }
    }

    for (const t of timed) {
      if (t.end <= t.start) {
        warnings.push({
          kind: "time_mismatch",
          severity: "warn",
          date,
          message: `「${t.a.title}」结束时间早于开始时间`,
        });
        continue;
      }
      if (t.a.duration != null && Math.abs(t.end - t.start - t.a.duration) > 15) {
        warnings.push({
          kind: "time_mismatch",
          severity: "info",
          date,
          message: `「${t.a.title}」的停留时长与起止时间不一致`,
        });
      }
    }

    const pending = list.filter((a) => a.status === "pending").length;
    if (pending > 0) {
      warnings.push({
        kind: "pending",
        severity: "info",
        date,
        message: `${date} 有 ${pending} 个项目待确认`,
      });
    }
  }

  if (unscheduledWantCount > 0) {
    warnings.push({
      kind: "unscheduled_want",
      severity: "info",
      message: `还有 ${unscheduledWantCount} 个「想去」的资源没有安排进行程`,
    });
  }

  return warnings;
}

export async function getItinerary(id: string) {
  const itinerary = await getItineraryOrThrow(id);
  const dates = enumerateDates(itinerary.travel.startDate, itinerary.travel.endDate);

  const unscheduledWants = await prisma.resource.count({
    where: {
      travelId: itinerary.travelId,
      userStatus: "want",
      activities: { none: {} },
    },
  });

  const days = dates.map((date) => ({
    date,
    activities: orderDayActivities(itinerary.activities.filter((a) => a.travelDate === date)),
  }));

  return {
    itinerary: {
      id: itinerary.id,
      travelId: itinerary.travelId,
      name: itinerary.name,
      description: itinerary.description,
      status: itinerary.status,
      planNotes: itinerary.planNotes ? JSON.parse(itinerary.planNotes) : [],
    },
    travel: itinerary.travel,
    dates,
    days,
    warnings: computeDayWarnings(dates, itinerary.activities, unscheduledWants),
  };
}

async function nextSortOrder(itineraryId: string, travelDate: string) {
  const last = await prisma.activity.findFirst({
    where: { itineraryId, travelDate },
    orderBy: { sortOrder: "desc" },
  });
  return (last?.sortOrder ?? -100) + 100;
}

function assertTimes(startTime?: string | null, endTime?: string | null) {
  if (startTime && endTime) {
    const s = timeToMinutes(startTime);
    const e = timeToMinutes(endTime);
    if (s != null && e != null && e <= s) {
      throw Errors.invalid("结束时间必须晚于开始时间");
    }
  }
}

async function assertDateInTrip(travelId: string, date: string) {
  const travel = await getTravelOrThrow(travelId);
  if (date < travel.startDate || date > travel.endDate) {
    throw Errors.invalid("行程日期必须落在旅行起止日期之内");
  }
}

async function assertResourceOfTravel(travelId: string, resourceId?: string | null) {
  if (!resourceId) return;
  const r = await prisma.resource.findUnique({ where: { id: resourceId } });
  if (!r || r.travelId !== travelId) throw Errors.invalid("关联资源不属于当前旅行");
}

export async function createActivity(itineraryId: string, raw: unknown) {
  const itinerary = await getItineraryOrThrow(itineraryId);
  const input = parseOrThrow(activityInputSchema, raw);

  await assertDateInTrip(itinerary.travelId, input.travelDate);
  assertTimes(input.startTime, input.endTime);
  await assertResourceOfTravel(itinerary.travelId, input.resourceId);

  let duration = input.duration ?? null;
  if (duration == null && input.startTime && input.endTime) {
    const s = timeToMinutes(input.startTime)!;
    const e = timeToMinutes(input.endTime)!;
    duration = e - s;
  }

  const activity = await prisma.activity.create({
    data: {
      itineraryId,
      resourceId: input.resourceId ?? null,
      title: input.title,
      category: input.category,
      travelDate: input.travelDate,
      startTime: input.startTime ?? null,
      endTime: input.endTime ?? null,
      duration,
      address: input.address ?? null,
      notes: input.notes ?? null,
      status: input.status ?? "pending",
      isLocked: input.isLocked ?? false,
      sortOrder: await nextSortOrder(itineraryId, input.travelDate),
    },
  });

  if (input.resourceId) await markResourceScheduled(input.resourceId);

  // 插进来的项目可能比已有项目更早，落库后立刻按时间重排当天
  await renumberDay(itineraryId, input.travelDate);
  const saved = await prisma.activity.findUnique({ where: { id: activity.id } });
  return saved ?? activity;
}

async function markResourceScheduled(resourceId: string) {
  await prisma.resource.updateMany({
    where: { id: resourceId, userStatus: "want" },
    data: { userStatus: "scheduled" },
  });
}

export async function updateActivity(id: string, raw: unknown) {
  const current = await prisma.activity.findUnique({
    where: { id },
    include: { itinerary: true },
  });
  if (!current) throw Errors.notFound("行程项目");

  const patch = parseOrThrow(activityInputSchema.partial(), raw);
  const travelId = current.itinerary.travelId;

  const nextDate = patch.travelDate ?? current.travelDate;
  if (patch.travelDate) await assertDateInTrip(travelId, patch.travelDate);
  await assertResourceOfTravel(travelId, patch.resourceId);

  const nextStart = patch.startTime !== undefined ? patch.startTime : current.startTime;
  const nextEnd = patch.endTime !== undefined ? patch.endTime : current.endTime;
  assertTimes(nextStart, nextEnd);

  const data: Record<string, unknown> = {};
  if (patch.title !== undefined) data.title = patch.title;
  if (patch.category !== undefined) data.category = patch.category;
  if (patch.travelDate !== undefined) data.travelDate = patch.travelDate;
  if (patch.startTime !== undefined) data.startTime = patch.startTime;
  if (patch.endTime !== undefined) data.endTime = patch.endTime;
  if (patch.address !== undefined) data.address = patch.address;
  if (patch.notes !== undefined) data.notes = patch.notes;
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.isLocked !== undefined) data.isLocked = patch.isLocked;
  if (patch.resourceId !== undefined) data.resourceId = patch.resourceId;

  if (patch.duration !== undefined) {
    data.duration = patch.duration;
  } else if (patch.startTime !== undefined || patch.endTime !== undefined) {
    if (nextStart && nextEnd) {
      data.duration = timeToMinutes(nextEnd)! - timeToMinutes(nextStart)!;
    }
  }

  const activity = await prisma.activity.update({ where: { id }, data });

  // 改了时间或换了日期，两天的顺序都可能变，各自重排一次
  const timeTouched = patch.startTime !== undefined || patch.endTime !== undefined;
  const dateChanged = !!patch.travelDate && patch.travelDate !== current.travelDate;
  if (timeTouched || dateChanged) {
    await renumberDay(current.itineraryId, nextDate);
    if (dateChanged) await renumberDay(current.itineraryId, current.travelDate);
  }
  if (patch.resourceId) await markResourceScheduled(patch.resourceId);

  return (await prisma.activity.findUnique({ where: { id } })) ?? activity;
}

export async function deleteActivity(id: string) {
  const current = await prisma.activity.findUnique({ where: { id } });
  if (!current) throw Errors.notFound("行程项目");

  await prisma.activity.delete({ where: { id } });
  await renumberDay(current.itineraryId, current.travelDate);

  if (current.resourceId) {
    const remaining = await prisma.activity.count({
      where: { resourceId: current.resourceId },
    });
    if (remaining === 0) {
      await prisma.resource.updateMany({
        where: { id: current.resourceId, userStatus: "scheduled" },
        data: { userStatus: "want" },
      });
    }
  }
  return { deleted: true };
}

/** 跨天移动 / 同日重排：以目标位置的序号为准，整组重编号 */
export async function moveActivity(
  id: string,
  input: { travelDate: string; toIndex: number }
) {
  const current = await prisma.activity.findUnique({
    where: { id },
    include: { itinerary: true },
  });
  if (!current) throw Errors.notFound("行程项目");

  const travelId = current.itinerary.travelId;
  await assertDateInTrip(travelId, input.travelDate);

  const targetList = await prisma.activity.findMany({
    where: {
      itineraryId: current.itineraryId,
      travelDate: input.travelDate,
      id: { not: id },
    },
    orderBy: { sortOrder: "asc" },
  });

  const index = Math.max(0, Math.min(input.toIndex, targetList.length));
  const orderedIds = targetList.map((a) => a.id);
  orderedIds.splice(index, 0, id);

  await runInTx(async (tx) => {
    await tx.activity.update({
      where: { id },
      data: { travelDate: input.travelDate },
    });
    for (let i = 0; i < orderedIds.length; i++) {
      await tx.activity.update({
        where: { id: orderedIds[i] },
        data: { sortOrder: i * 100 },
      });
    }
  });

  // 拖动即定序：目标那天按拖放顺序把时间整体顺延一次，
  // 否则「按时间排序」会把拖出来的顺序再收回去。
  const retime = await retimeDayByOrder(current.itineraryId, input.travelDate, orderedIds);

  if (current.travelDate !== input.travelDate) {
    await renumberDay(current.itineraryId, current.travelDate);
  }

  // 目标日再按时间收一次，避免拖进来的项目落在错误位置
  await renumberDay(current.itineraryId, input.travelDate);
  const saved = await prisma.activity.findUnique({ where: { id } });
  return { activity: saved, retime };
}

/**
 * 按「开始时间优先」重排当天并回写 sortOrder。
 * 有时间的项目按时间走，没时间的留在末尾按原手动顺序，序号统一成 0/100/200…
 */
export async function renumberDay(itineraryId: string, travelDate: string) {
  const rows = await prisma.activity.findMany({
    where: { itineraryId, travelDate },
    orderBy: [{ sortOrder: "asc" }],
  });
  const ordered = orderDayActivities(rows);
  for (let i = 0; i < ordered.length; i++) {
    const next = i * 100;
    if (ordered[i].sortOrder !== next) {
      await prisma.activity.update({
        where: { id: ordered[i].id },
        data: { sortOrder: next },
      });
    }
  }
  return ordered.map((a, i) => ({ id: a.id, sortOrder: i * 100 }));
}

export type RetimeOutcome =
  | { applied: true; slots: RetimedSlot[] }
  | { applied: false; reason: "no_time" | "overflow" };

/**
 * 「按顺序重排时间」：按给定顺序把当天的时间重新铺一遍。
 *
 * 只在当天已经有项目填了开始时间时生效 —— 一天里全是没时间的项目，
 * 说明用户在用纯手动顺序，这时凭空造时间是错的。
 */
export async function retimeDayByOrder(
  itineraryId: string,
  travelDate: string,
  orderedIds: string[]
): Promise<RetimeOutcome> {
  const rows = await prisma.activity.findMany({
    where: { itineraryId, travelDate },
  });
  if (rows.length === 0) return { applied: false, reason: "no_time" };
  if (!hasAnyStartTime(rows)) return { applied: false, reason: "no_time" };

  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered: typeof rows = [];
  for (const id of orderedIds) {
    const row = byId.get(id);
    if (row) ordered.push(row);
  }
  // 兜底：顺序里没提到的项目追加到末尾，保证一个都不漏
  for (const row of rows) {
    if (!ordered.some((o) => o.id === row.id)) ordered.push(row);
  }

  const slots = planRetimeByOrder(ordered);
  if (!slots) return { applied: false, reason: "overflow" };

  await prisma.$transaction(
    slots.map((s) =>
      prisma.activity.update({
        where: { id: s.id },
        data: {
          startTime: s.startTime,
          endTime: s.endTime,
          ...(s.endTime ? { duration: s.durationMinutes } : {}),
        },
      })
    )
  );

  return { applied: true, slots };
}

/** 供 UI 展示「结束时间」建议（开始时间 + 时长） */
export function suggestEndTime(startTime: string, durationMinutes: number) {
  const s = timeToMinutes(startTime);
  if (s == null) return null;
  return minutesToTime(s + durationMinutes);
}
