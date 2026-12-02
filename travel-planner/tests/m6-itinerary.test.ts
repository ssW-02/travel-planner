import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import {
  createItinerary,
  activateItinerary,
  getItinerary,
  createActivity,
  updateActivity,
  deleteActivity,
  moveActivity,
  computeDayWarnings,
} from "@/lib/services/itinerary";

const D1 = "2026-04-01";
const D2 = "2026-04-02";

async function setup() {
  const travel = await seedTravel();
  const itinerary = await createItinerary(travel.id, { name: "正式行程" });
  await activateItinerary(itinerary.id);
  return { travel, itinerary };
}

beforeEach(async () => {
  await resetDb();
});

describe("M6 · 行程项目增删改", () => {
  it("新增项目自动计算时长与排序", async () => {
    const { itinerary } = await setup();
    const a = await createActivity(itinerary.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
      startTime: "09:00",
      endTime: "10:30",
    });
    expect(a.duration).toBe(90);
    expect(a.sortOrder).toBe(0);
    expect(a.status).toBe("pending");
    expect(a.isLocked).toBe(false);

    const b = await createActivity(itinerary.id, {
      title: "二年坂",
      category: "attraction",
      travelDate: D1,
    });
    expect(b.sortOrder).toBe(100);
  });

  it("日期超出旅行区间被拒绝", async () => {
    const { itinerary } = await setup();
    await expect(
      createActivity(itinerary.id, {
        title: "越界",
        category: "other",
        travelDate: "2026-05-01",
      })
    ).rejects.toThrow(/旅行起止日期/);
  });

  it("结束时间早于开始时间被拒绝", async () => {
    const { itinerary } = await setup();
    await expect(
      createActivity(itinerary.id, {
        title: "错误时间",
        category: "other",
        travelDate: D1,
        startTime: "15:00",
        endTime: "14:00",
      })
    ).rejects.toThrow(/结束时间/);
  });

  it("不能关联其他旅行的资源", async () => {
    const { itinerary } = await setup();
    const other = await seedTravel({ name: "别的旅行" });
    const r = await prisma.resource.create({
      data: {
        travelId: other.id,
        name: "别处景点",
        nameNormalized: "别处景点",
        category: "attraction",
      },
    });
    await expect(
      createActivity(itinerary.id, {
        title: "错误关联",
        category: "attraction",
        travelDate: D1,
        resourceId: r.id,
      })
    ).rejects.toThrow(/不属于当前旅行/);
  });

  it("关联资源后资源状态变为已安排", async () => {
    const { travel, itinerary } = await setup();
    const r = await prisma.resource.create({
      data: {
        travelId: travel.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
        userStatus: "want",
      },
    });
    await createActivity(itinerary.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
      resourceId: r.id,
    });
    const after = await prisma.resource.findUnique({ where: { id: r.id } });
    expect(after?.userStatus).toBe("scheduled");
  });

  it("修改时间会同步更新停留时长", async () => {
    const { itinerary } = await setup();
    const a = await createActivity(itinerary.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
      startTime: "09:00",
      endTime: "10:00",
    });
    const updated = await updateActivity(a.id, { endTime: "11:30" });
    expect(updated.duration).toBe(150);
  });

  it("可以标记确认、完成与锁定", async () => {
    const { itinerary } = await setup();
    const a = await createActivity(itinerary.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
    });
    const confirmed = await updateActivity(a.id, { status: "confirmed" });
    expect(confirmed.status).toBe("confirmed");
    const locked = await updateActivity(a.id, { isLocked: true });
    expect(locked.isLocked).toBe(true);
    const done = await updateActivity(a.id, { status: "done" });
    expect(done.status).toBe("done");
  });

  it("删除项目后同一天重新编号", async () => {
    const { itinerary } = await setup();
    const a = await createActivity(itinerary.id, {
      title: "A",
      category: "other",
      travelDate: D1,
    });
    await createActivity(itinerary.id, { title: "B", category: "other", travelDate: D1 });
    const c = await createActivity(itinerary.id, {
      title: "C",
      category: "other",
      travelDate: D1,
    });

    await deleteActivity(a.id);

    const rows = await prisma.activity.findMany({
      where: { travelDate: D1 },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => r.title)).toEqual(["B", "C"]);
    expect(rows.map((r) => r.sortOrder)).toEqual([0, 100]);
    void c;
  });

  it("删除唯一引用该资源的项目后，资源回到想去", async () => {
    const { travel, itinerary } = await setup();
    const r = await prisma.resource.create({
      data: {
        travelId: travel.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
        userStatus: "want",
      },
    });
    const a = await createActivity(itinerary.id, {
      title: "清水寺",
      category: "attraction",
      travelDate: D1,
      resourceId: r.id,
    });
    expect((await prisma.resource.findUnique({ where: { id: r.id } }))?.userStatus).toBe(
      "scheduled"
    );

    await deleteActivity(a.id);
    expect((await prisma.resource.findUnique({ where: { id: r.id } }))?.userStatus).toBe("want");
  });
});

describe("M6 · 排序与跨天移动", () => {
  async function seedThree() {
    const { itinerary } = await setup();
    const a = await createActivity(itinerary.id, { title: "A", category: "other", travelDate: D1 });
    const b = await createActivity(itinerary.id, { title: "B", category: "other", travelDate: D1 });
    const c = await createActivity(itinerary.id, { title: "C", category: "other", travelDate: D1 });
    return { itinerary, a, b, c };
  }

  it("同日拖到最前面", async () => {
    const { c } = await seedThree();
    await moveActivity(c.id, { travelDate: D1, toIndex: 0 });
    const rows = await prisma.activity.findMany({
      where: { travelDate: D1 },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => r.title)).toEqual(["C", "A", "B"]);
    expect(rows.map((r) => r.sortOrder)).toEqual([0, 100, 200]);
  });

  it("跨天移动后两天都重新编号", async () => {
    const { b } = await seedThree();
    await moveActivity(b.id, { travelDate: D2, toIndex: 0 });

    const d1 = await prisma.activity.findMany({
      where: { travelDate: D1 },
      orderBy: { sortOrder: "asc" },
    });
    const d2 = await prisma.activity.findMany({
      where: { travelDate: D2 },
      orderBy: { sortOrder: "asc" },
    });
    expect(d1.map((r) => r.title)).toEqual(["A", "C"]);
    expect(d1.map((r) => r.sortOrder)).toEqual([0, 100]);
    expect(d2.map((r) => r.title)).toEqual(["B"]);
  });

  it("移动到越界索引会被收敛到合法范围", async () => {
    const { a } = await seedThree();
    await moveActivity(a.id, { travelDate: D1, toIndex: 99 });
    const rows = await prisma.activity.findMany({
      where: { travelDate: D1 },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((r) => r.title)).toEqual(["B", "C", "A"]);
  });

  it("移动到旅行区间外的日期被拒绝", async () => {
    const { a } = await seedThree();
    await expect(moveActivity(a.id, { travelDate: "2026-06-01", toIndex: 0 })).rejects.toThrow(
      /旅行起止日期/
    );
  });
});

describe("M6 · 同一旅行只有一个正式行程", () => {
  it("激活新行程会归档旧的", async () => {
    const travel = await seedTravel();
    const a = await createItinerary(travel.id, { name: "A" });
    const b = await createItinerary(travel.id, { name: "B" });

    await activateItinerary(a.id);
    await activateItinerary(b.id);

    const rows = await prisma.itinerary.findMany({ where: { travelId: travel.id } });
    expect(rows.filter((r) => r.status === "active")).toHaveLength(1);
    expect(rows.find((r) => r.status === "active")?.name).toBe("B");
    expect(rows.find((r) => r.name === "A")?.status).toBe("archived");
  });
});

describe("M6 · 行程完整性提醒", () => {
  it("空白天会提示", () => {
    const w = computeDayWarnings([D1, D2], []);
    expect(w.filter((x) => x.kind === "empty_day")).toHaveLength(2);
  });

  it("时间重叠会提示", () => {
    const w = computeDayWarnings(
      [D1],
      [
        {
          id: "1",
          title: "A",
          travelDate: D1,
          startTime: "09:00",
          endTime: "11:00",
          duration: 120,
          status: "confirmed",
        },
        {
          id: "2",
          title: "B",
          travelDate: D1,
          startTime: "10:00",
          endTime: "12:00",
          duration: 120,
          status: "confirmed",
        },
      ]
    );
    expect(w.some((x) => x.kind === "overlap")).toBe(true);
  });

  it("相邻不重叠不误报", () => {
    const w = computeDayWarnings(
      [D1],
      [
        {
          id: "1",
          title: "A",
          travelDate: D1,
          startTime: "09:00",
          endTime: "11:00",
          duration: 120,
          status: "confirmed",
        },
        {
          id: "2",
          title: "B",
          travelDate: D1,
          startTime: "11:00",
          endTime: "12:00",
          duration: 60,
          status: "confirmed",
        },
      ]
    );
    expect(w.some((x) => x.kind === "overlap")).toBe(false);
  });

  it("待确认项目会提示", () => {
    const w = computeDayWarnings(
      [D1],
      [
        {
          id: "1",
          title: "A",
          travelDate: D1,
          startTime: null,
          endTime: null,
          duration: null,
          status: "pending",
        },
      ]
    );
    expect(w.some((x) => x.kind === "pending")).toBe(true);
  });

  it("有想去资源未安排会提示", () => {
    const w = computeDayWarnings([D1], [], 3);
    expect(w.some((x) => x.kind === "unscheduled_want")).toBe(true);
  });

  it("时长与起止时间不一致会提示", () => {
    const w = computeDayWarnings(
      [D1],
      [
        {
          id: "1",
          title: "A",
          travelDate: D1,
          startTime: "09:00",
          endTime: "12:00",
          duration: 60,
          status: "confirmed",
        },
      ]
    );
    expect(w.some((x) => x.kind === "time_mismatch")).toBe(true);
  });
});

describe("M6 · 每日行程视图", () => {
  it("按日期分组并带上旅行区间", async () => {
    const { travel, itinerary } = await setup();
    await createActivity(itinerary.id, { title: "A", category: "other", travelDate: D1 });
    await createActivity(itinerary.id, { title: "B", category: "other", travelDate: D2 });

    const view = await getItinerary(itinerary.id);
    expect(view.dates).toHaveLength(5);
    expect(view.days[0].activities.map((a) => a.title)).toEqual(["A"]);
    expect(view.days[1].activities.map((a) => a.title)).toEqual(["B"]);
    expect(view.days[2].activities).toEqual([]);
    expect(view.travel.id).toBe(travel.id);
    expect(view.warnings.some((w) => w.kind === "empty_day")).toBe(true);
  });

  it("未安排的想去资源计入提醒", async () => {
    const { travel, itinerary } = await setup();
    await prisma.resource.create({
      data: {
        travelId: travel.id,
        name: "金阁寺",
        nameNormalized: "金阁寺",
        category: "attraction",
        userStatus: "want",
      },
    });
    const view = await getItinerary(itinerary.id);
    expect(view.warnings.some((w) => w.kind === "unscheduled_want")).toBe(true);
  });
});
