import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  activitySlotMinutes,
  hasAnyStartTime,
  planRetimeByOrder,
} from "@/lib/activity-retime";
import {
  createActivity,
  getItinerary,
  moveActivity,
  retimeDayByOrder,
} from "@/lib/services/itinerary";
import { resetDb, seedTravel } from "./helpers";

/**
 * 「按顺序重排时间」：拖动调整顺序后，当天的时间要跟着顺延。
 *
 * 背景：上一版里填了开始时间的项目顺序由时间决定，拖动会被时间规则立刻收回，
 * 于是只能提示「改时间即可调整顺序」。现在拖动本身就能改时间。
 */

const D1 = "2026-04-01";
const D2 = "2026-04-02";

function slot(id: string, startTime: string | null, endTime: string | null, duration: number | null = null) {
  return { id, startTime, endTime, duration };
}

beforeEach(async () => {
  await resetDb();
});

async function seedDay() {
  const t = await seedTravel();
  const it = await prisma.itinerary.create({
    data: { travelId: t.id, name: "行程", status: "active" },
  });
  const temple = await createActivity(it.id, {
    title: "清水寺",
    category: "attraction",
    travelDate: D1,
    startTime: "09:00",
    endTime: "10:30",
  });
  const market = await createActivity(it.id, {
    title: "锦市场吃午饭",
    category: "food",
    travelDate: D1,
    startTime: "12:00",
    endTime: "13:00",
  });
  return { travel: t, itinerary: it, temple, market };
}

describe("按顺序重排时间 · 纯函数", () => {
  it("顺序调换后，时间锚点按新顺序重新套用", () => {
    const temple = slot("temple", "09:00", "10:30");
    const market = slot("market", "12:00", "13:00");

    const slots = planRetimeByOrder([market, temple])!;
    expect(slots.map((s) => [s.id, s.startTime, s.endTime])).toEqual([
      ["market", "09:00", "10:00"],
      ["temple", "12:00", "13:30"],
    ]);
  });

  it("保留每个项目自己的时长，不做压缩", () => {
    const short = slot("short", "09:00", "09:30");
    const long = slot("long", "14:00", "17:00");

    const slots = planRetimeByOrder([long, short])!;
    expect(slots.map((s) => s.durationMinutes)).toEqual([180, 30]);
    expect([slots[0].startTime, slots[0].endTime]).toEqual(["09:00", "12:00"]);
    expect([slots[1].startTime, slots[1].endTime]).toEqual(["14:00", "14:30"]);
  });

  it("前一项结束晚于下一个锚点时往后顺延，不产生重叠", () => {
    const a = slot("a", "09:00", "12:00");
    const b = slot("b", "10:00", "11:00");

    const slots = planRetimeByOrder([a, b])!;
    expect([slots[1].startTime, slots[1].endTime]).toEqual(["12:00", "13:00"]);
  });

  it("没填时间的项目也排进时间轴，拿到自己的时段", () => {
    const timed = slot("timed", "09:00", "10:00");
    const free = slot("free", null, null);

    const slots = planRetimeByOrder([free, timed])!;
    expect(slots.map((s) => [s.id, s.startTime])).toEqual([
      ["free", "09:00"],
      ["timed", "10:00"],
    ]);
  });

  it("原本没有结束时间的项目，重排后仍然没有结束时间", () => {
    const openEnded = slot("open", "08:00", null);
    const timed = slot("timed", "10:00", "11:00");

    const slots = planRetimeByOrder([openEnded, timed])!;
    expect(slots[0].endTime).toBeNull();
    // 它按默认时长（60 分钟）占位，后面的项目仍是自己的锚点
    expect(slots[1].startTime).toBe("10:00");
  });

  it("一天里全都没填时间时，不凭空造时间", () => {
    expect(planRetimeByOrder([slot("a", null, null), slot("b", null, null)])).toBeNull();
    expect(hasAnyStartTime([{ startTime: null }])).toBe(false);
  });

  it("排不进当天就返回 null，交给调用方保留原时间", () => {
    const late = slot("late", "23:30", null, 90);
    expect(planRetimeByOrder([late])).toBeNull();
  });

  it("空列表返回空结果", () => {
    expect(planRetimeByOrder([])).toEqual([]);
  });

  it("时长取值优先级：起止时间 > duration 字段 > 默认 60 分钟", () => {
    expect(activitySlotMinutes(slot("a", "09:00", "10:00", 5))).toBe(60);
    expect(activitySlotMinutes(slot("b", null, null, 45))).toBe(45);
    expect(activitySlotMinutes(slot("c", null, null, null))).toBe(60);
  });
});

describe("按顺序重排时间 · 同日拖动", () => {
  it("把午饭拖到最前，顺序和时间都跟着变", async () => {
    const { itinerary, temple, market } = await seedDay();

    const res = await moveActivity(market.id, { travelDate: D1, toIndex: 0 });
    expect(res.retime).toMatchObject({ applied: true });

    const day = (await getItinerary(itinerary.id)).days.find((d) => d.date === D1)!;
    expect(day.activities.map((a) => a.title)).toEqual(["锦市场吃午饭", "清水寺"]);
    expect(day.activities.map((a) => [a.startTime, a.endTime])).toEqual([
      ["09:00", "10:00"],
      ["12:00", "13:30"],
    ]);

    // 时长不能被顺延改掉
    const templeRow = await prisma.activity.findUnique({ where: { id: temple.id } });
    expect(templeRow?.duration).toBe(90);

    // 序号也要与时间一致，不能只是显示顺序变了
    const rows = await prisma.activity.findMany({
      where: { itineraryId: itinerary.id, travelDate: D1 },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => [r.id, r.sortOrder])).toEqual([
      [market.id, 0],
      [temple.id, 100],
    ]);
  });

  it("拖到末尾同样生效", async () => {
    const { itinerary, temple } = await seedDay();

    await moveActivity(temple.id, { travelDate: D1, toIndex: 1 });

    const day = (await getItinerary(itinerary.id)).days.find((d) => d.date === D1)!;
    expect(day.activities.map((a) => a.title)).toEqual(["锦市场吃午饭", "清水寺"]);
    expect(day.activities.map((a) => a.startTime)).toEqual(["09:00", "12:00"]);
  });

  it("一天里全都没填时间时，拖动只改顺序、不造时间", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });
    const a = await createActivity(it.id, { title: "A", category: "other", travelDate: D1 });
    await createActivity(it.id, { title: "B", category: "other", travelDate: D1 });
    const c = await createActivity(it.id, { title: "C", category: "other", travelDate: D1 });

    const res = await moveActivity(c.id, { travelDate: D1, toIndex: 0 });
    expect(res.retime).toEqual({ applied: false, reason: "no_time" });

    const day = (await getItinerary(it.id)).days.find((d) => d.date === D1)!;
    expect(day.activities.map((a) => a.title)).toEqual(["C", "A", "B"]);
    expect(day.activities.map((a) => a.startTime)).toEqual([null, null, null]);
    expect(a.id).toBeTruthy();
  });
});

describe("按顺序重排时间 · 跨天拖动", () => {
  it("拖到另一天的开头，就落在开头，时间跟着顺延", async () => {
    const { itinerary, market } = await seedDay();
    const nextMorning = await createActivity(itinerary.id, {
      title: "伏见稻荷",
      category: "attraction",
      travelDate: D2,
      startTime: "09:00",
      endTime: "11:00",
    });

    const res = await moveActivity(market.id, { travelDate: D2, toIndex: 0 });
    expect(res.retime).toMatchObject({ applied: true });

    const day2 = (await getItinerary(itinerary.id)).days.find((d) => d.date === D2)!;
    expect(day2.activities.map((a) => a.title)).toEqual(["锦市场吃午饭", "伏见稻荷"]);
    expect(day2.activities.map((a) => a.startTime)).toEqual(["09:00", "12:00"]);

    const temple = (await getItinerary(itinerary.id)).days.find((d) => d.date === D1)!;
    expect(temple.activities).toHaveLength(1);
    expect(nextMorning.id).toBeTruthy();
  });

  it("拖到另一天的末尾，就排在末尾", async () => {
    const { itinerary, temple } = await seedDay();
    await createActivity(itinerary.id, {
      title: "伏见稻荷",
      category: "attraction",
      travelDate: D2,
      startTime: "09:00",
      endTime: "11:00",
    });

    await moveActivity(temple.id, { travelDate: D2, toIndex: 1 });

    const day2 = (await getItinerary(itinerary.id)).days.find((d) => d.date === D2)!;
    expect(day2.activities.map((a) => a.title)).toEqual(["伏见稻荷", "清水寺"]);
    // 伏见稻荷 09:00-11:00 结束之后才轮到清水寺
    expect(day2.activities.map((a) => a.startTime)).toEqual(["09:00", "11:00"]);
  });
});

describe("按顺序重排时间 · 服务层直接调用", () => {
  it("传空顺序时保持原样，不误伤时间", async () => {
    const { itinerary } = await seedDay();
    const before = await prisma.activity.findMany({
      where: { itineraryId: itinerary.id },
      orderBy: { startTime: "asc" },
    });

    const res = await retimeDayByOrder(itinerary.id, D1, []);
    expect(res).toMatchObject({ applied: true });

    const after = await prisma.activity.findMany({
      where: { itineraryId: itinerary.id },
      orderBy: { startTime: "asc" },
    });
    expect(after.map((r) => [r.id, r.startTime, r.endTime])).toEqual(
      before.map((r) => [r.id, r.startTime, r.endTime])
    );
  });

  it("没有项目的日期直接返回 no_time", async () => {
    const { itinerary } = await seedDay();
    expect(await retimeDayByOrder(itinerary.id, "2026-04-05", [])).toEqual({
      applied: false,
      reason: "no_time",
    });
  });
});
