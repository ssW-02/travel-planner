import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  isTimeOrderedDay,
  orderDayActivities,
  sortActivitiesByDateThenTime,
} from "@/lib/activity-order";
import {
  createActivity,
  deleteActivity,
  getItinerary,
  moveActivity,
  updateActivity,
} from "@/lib/services/itinerary";
import { resetDb, seedTravel } from "./helpers";

/**
 * 问题一：每日行程没有按开始/结束时间更新前后顺序。
 *
 * 期望行为：填了时间的项目严格按时间先后排列；没填时间的排在当天末尾，
 * 彼此之间保留拖动得到的手动顺序。
 */

const D1 = "2026-04-01";
const D2 = "2026-04-02";

function act(id: string, startTime: string | null, sortOrder: number, endTime: string | null = null) {
  return { id, startTime, endTime, sortOrder };
}

beforeEach(async () => {
  await resetDb();
});

describe("问题一 · 排序规则（纯函数）", () => {
  it("按开始时间从早到晚排", () => {
    const out = orderDayActivities([act("c", "16:00", 0), act("a", "09:00", 100), act("b", "12:30", 200)]);
    expect(out.map((a) => a.id)).toEqual(["a", "b", "c"]);
  });

  it("开始时间相同时，结束时间早的排前面", () => {
    const out = orderDayActivities([
      act("long", "09:00", 0, "12:00"),
      act("short", "09:00", 100, "10:00"),
    ]);
    expect(out.map((a) => a.id)).toEqual(["short", "long"]);
  });

  it("没填时间的项目排在当天末尾，并保留它们之间的手动顺序", () => {
    const out = orderDayActivities([
      act("no2", null, 0),
      act("timed", "08:00", 100),
      act("no1", null, 200),
    ]);
    expect(out.map((a) => a.id)).toEqual(["timed", "no2", "no1"]);
  });

  it("全部没填时间时完全按手动顺序，不做任何自动调整", () => {
    const out = orderDayActivities([act("b", null, 100), act("a", null, 0), act("c", null, 200)]);
    expect(out.map((a) => a.id)).toEqual(["a", "b", "c"]);
  });

  it("跨天先按日期再按当天时间", () => {
    const out = sortActivitiesByDateThenTime([
      { id: "d2-late", travelDate: D2, startTime: "18:00", endTime: null, sortOrder: 0 },
      { id: "d1-late", travelDate: D1, startTime: "20:00", endTime: null, sortOrder: 0 },
      { id: "d1-early", travelDate: D1, startTime: "09:00", endTime: null, sortOrder: 100 },
    ]);
    expect(out.map((a) => a.id)).toEqual(["d1-early", "d1-late", "d2-late"]);
  });

  it("判断一天是否按时间排序", () => {
    expect(isTimeOrderedDay([{ startTime: null }, { startTime: "09:00" }])).toBe(true);
    expect(isTimeOrderedDay([{ startTime: null }])).toBe(false);
  });
});

describe("问题一 · 新增项目后顺序自动更新", () => {
  it("先建下午的项目再建上午的项目，上午的会排到前面", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });

    const afternoon = await createActivity(it.id, {
      title: "伏见稻荷",
      category: "attraction",
      travelDate: D1,
      startTime: "15:00",
      endTime: "17:00",
    });
    const morning = await createActivity(it.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
      startTime: "09:00",
      endTime: "11:00",
    });

    const view = await getItinerary(it.id);
    const day = view.days.find((d) => d.date === D1)!;
    expect(day.activities.map((a) => a.title)).toEqual(["清水寺", "伏见稻荷"]);

    // 序号也要跟着落到 0 / 100，不能只改显示
    const rows = await prisma.activity.findMany({
      where: { itineraryId: it.id },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => [r.id, r.sortOrder])).toEqual([
      [morning.id, 0],
      [afternoon.id, 100],
    ]);
  });

  it("没填时间的项目插在末尾，不会挤到有时间的前面", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });

    await createActivity(it.id, {
      title: "早餐",
      category: "food",
      travelDate: D1,
      startTime: "08:00",
    });
    await createActivity(it.id, { title: "随便逛逛", category: "attraction", travelDate: D1 });

    const view = await getItinerary(it.id);
    const day = view.days.find((d) => d.date === D1)!;
    expect(day.activities.map((a) => a.title)).toEqual(["早餐", "随便逛逛"]);
  });
});

describe("问题一 · 改时间后顺序跟着变", () => {
  it("把后面的项目开始时间改早，它会移到最前", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });

    const a = await createActivity(it.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
      startTime: "10:00",
    });
    const b = await createActivity(it.id, {
      title: "金阁寺",
      category: "attraction",
      travelDate: D1,
      startTime: "14:00",
    });

    await updateActivity(b.id, { startTime: "07:30" });

    const view = await getItinerary(it.id);
    const day = view.days.find((d) => d.date === D1)!;
    expect(day.activities.map((a) => a.title)).toEqual(["金阁寺", "清水寺"]);

    const rows = await prisma.activity.findMany({
      where: { itineraryId: it.id },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => r.id)).toEqual([b.id, a.id]);
  });

  it("清空开始时间后，项目退到当天末尾", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });

    const timed = await createActivity(it.id, {
      title: "有时间的",
      category: "attraction",
      travelDate: D1,
      startTime: "09:00",
    });
    const free = await createActivity(it.id, { title: "没时间的", category: "other", travelDate: D1 });

    await updateActivity(timed.id, { startTime: null, endTime: null });

    const view = await getItinerary(it.id);
    const day = view.days.find((d) => d.date === D1)!;
    // 都变成没时间后，按 sortOrder：原先排第一的仍然在前
    expect(day.activities.map((a) => a.id)).toEqual([timed.id, free.id]);

    // 再给 free 填一个早时间，它就应该到前面
    await updateActivity(free.id, { startTime: "06:00" });
    const next = await getItinerary(it.id);
    expect(next.days.find((d) => d.date === D1)!.activities.map((a) => a.id)).toEqual([
      free.id,
      timed.id,
    ]);
  });
});

describe("问题一 · 删除与跨天移动后的顺序", () => {
  it("删掉中间一项后，剩余项目序号重新连续", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });

    const a = await createActivity(it.id, {
      title: "A",
      category: "attraction",
      travelDate: D1,
      startTime: "08:00",
    });
    const b = await createActivity(it.id, {
      title: "B",
      category: "attraction",
      travelDate: D1,
      startTime: "10:00",
    });
    const c = await createActivity(it.id, {
      title: "C",
      category: "attraction",
      travelDate: D1,
      startTime: "12:00",
    });

    await deleteActivity(b.id);

    const rows = await prisma.activity.findMany({
      where: { itineraryId: it.id },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => [r.id, r.sortOrder])).toEqual([
      [a.id, 0],
      [c.id, 100],
    ]);
  });

  it("跨天拖动后，按落点顺序重排目标那天的时间", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });

    const existing = await createActivity(it.id, {
      title: "第二天早上",
      category: "attraction",
      travelDate: D2,
      startTime: "09:00",
    });
    const moving = await createActivity(it.id, {
      title: "第一天赶早",
      category: "attraction",
      travelDate: D1,
      startTime: "08:00",
    });

    // 拖到第二天末尾 → 排在末尾，时间跟着顺延（不再由原来的 08:00 决定位置）
    await moveActivity(moving.id, { travelDate: D2, toIndex: 1 });

    const view = await getItinerary(it.id);
    expect(view.days.find((d) => d.date === D1)!.activities).toHaveLength(0);
    expect(view.days.find((d) => d.date === D2)!.activities.map((a) => a.title)).toEqual([
      "第二天早上",
      "第一天赶早",
    ]);
    const rows = await prisma.activity.findMany({
      where: { itineraryId: it.id, travelDate: D2 },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => r.id)).toEqual([existing.id, moving.id]);
  });
});
