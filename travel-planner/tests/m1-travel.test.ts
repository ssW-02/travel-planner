import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import {
  createTravel,
  updateTravel,
  deleteTravel,
  listTravels,
  getOverview,
} from "@/lib/services/travel";
import {
  computePlanningProgress,
  computeCompleteness,
} from "@/lib/services/progress";

beforeEach(async () => {
  await resetDb();
});

describe("M1 · 创建旅行", () => {
  it("创建成功后字段完整、天数正确", async () => {
    const t = await createTravel({
      name: " 日本关西 5 日游 ",
      destination: "大阪/京都",
      startDate: "2026-04-01",
      endDate: "2026-04-05",
      travelerCount: 2,
      budget: 12000,
      budgetType: "total",
      preferences: ["景点为主", "自然风光"],
      travelPace: "normal",
    });
    expect(t.name).toBe("日本关西 5 日游");
    expect(t.days).toBe(5);
    expect(t.preferences).toEqual(["景点为主", "自然风光"]);
    expect(t.budget).toBe(12000);
  });

  it("偏好与节奏允许为空（PRD 不强制选择）", async () => {
    const t = await createTravel({
      name: "无偏好旅行",
      destination: "东京",
      startDate: "2026-05-01",
      endDate: "2026-05-02",
      travelerCount: 1,
    });
    expect(t.preferences).toEqual([]);
    expect(t.travelPace).toBeNull();
  });

  it("结束日期早于开始日期被拒绝", async () => {
    await expect(
      createTravel({
        name: "错误日期",
        destination: "东京",
        startDate: "2026-05-05",
        endDate: "2026-05-01",
        travelerCount: 1,
      })
    ).rejects.toThrow(/结束日期/);
  });

  it("缺少必填项被拒绝", async () => {
    await expect(
      createTravel({
        destination: "东京",
        startDate: "2026-05-01",
        endDate: "2026-05-02",
        travelerCount: 1,
      })
    ).rejects.toThrow(/旅行名称/);
  });

  it("人数小于 1 被拒绝", async () => {
    await expect(
      createTravel({
        name: "x",
        destination: "东京",
        startDate: "2026-05-01",
        endDate: "2026-05-02",
        travelerCount: 0,
      })
    ).rejects.toThrow(/出行人数/);
  });

  it("不存在的日期被拒绝", async () => {
    await expect(
      createTravel({
        name: "x",
        destination: "东京",
        startDate: "2026-02-30",
        endDate: "2026-03-02",
        travelerCount: 1,
      })
    ).rejects.toThrow(/日期/);
  });
});

describe("M1 · 编辑旅行的行程影响提示（PRD 5.1 / 5.8）", () => {
  it("没有正式行程时，修改日期不提示", async () => {
    const t = await seedTravel();
    const res = await updateTravel(t.id, { endDate: "2026-04-08" });
    expect(res.impact.shouldWarn).toBe(false);
    expect(res.impact.changedFields).toContain("endDate");
    expect(res.impact.message).toBeNull();
  });

  it("存在正式行程时，修改日期触发提示且给出可读文案", async () => {
    const t = await seedTravel();
    await prisma.itinerary.create({
      data: { travelId: t.id, name: "正式行程", status: "active" },
    });
    const res = await updateTravel(t.id, { endDate: "2026-04-08" });
    expect(res.impact.shouldWarn).toBe(true);
    expect(res.impact.hasActiveItinerary).toBe(true);
    expect(res.impact.message).toBe(
      "本次修改可能影响当前行程，是否需要重新生成调整建议？"
    );
    expect(res.dateRangeChanged).toBe(true);
  });

  it("只改名称不会误报影响（名称不在影响字段内）", async () => {
    const t = await seedTravel();
    await prisma.itinerary.create({
      data: { travelId: t.id, name: "正式行程", status: "active" },
    });
    const res = await updateTravel(t.id, { name: "改名了" });
    expect(res.impact.changedFields).toEqual([]);
    expect(res.impact.shouldWarn).toBe(false);
  });

  it("把偏好改成相同内容不算变化", async () => {
    const t = await seedTravel();
    const res = await updateTravel(t.id, {
      preferences: ["景点为主", "自然风光"],
    });
    expect(res.impact.changedFields).not.toContain("preferences");
  });

  it("编辑不会直接改动已有行程项目", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "正式行程", status: "active" },
    });
    const act = await prisma.activity.create({
      data: {
        itineraryId: it.id,
        title: "清水寺",
        category: "attraction",
        travelDate: "2026-04-01",
      },
    });
    await updateTravel(t.id, { endDate: "2026-04-09" });
    const after = await prisma.activity.findUnique({ where: { id: act.id } });
    expect(after?.travelDate).toBe("2026-04-01");
    expect(after?.updatedAt.getTime()).toBe(act.updatedAt.getTime());
  });
});

describe("M1 · 删除旅行", () => {
  it("删除后关联的资料、资源、行程、版本一并清理", async () => {
    const t = await seedTravel();
    const s = await prisma.source.create({
      data: { travelId: t.id, sourceType: "text", title: "攻略", rawText: "x" },
    });
    const r = await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
      },
    });
    await prisma.resourceSource.create({
      data: { resourceId: r.id, sourceId: s.id },
    });
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "正式行程", status: "active" },
    });
    await prisma.activity.create({
      data: {
        itineraryId: it.id,
        resourceId: r.id,
        title: "清水寺",
        category: "attraction",
        travelDate: "2026-04-01",
      },
    });
    await prisma.planVersion.create({
      data: {
        travelId: t.id,
        itineraryId: it.id,
        versionNumber: 1,
        snapshotData: "{}",
        changeDescription: "初始",
        changeType: "initial",
      },
    });

    await deleteTravel(t.id);

    expect(await prisma.travel.count()).toBe(0);
    expect(await prisma.source.count()).toBe(0);
    expect(await prisma.resource.count()).toBe(0);
    expect(await prisma.resourceSource.count()).toBe(0);
    expect(await prisma.itinerary.count()).toBe(0);
    expect(await prisma.activity.count()).toBe(0);
    expect(await prisma.planVersion.count()).toBe(0);
  });

  it("删除不存在的旅行报 404", async () => {
    await expect(deleteTravel("nope")).rejects.toThrow(/不存在/);
  });
});

describe("M1 · 首页列表", () => {
  it("按更新时间倒序并带统计数", async () => {
    const a = await seedTravel({ name: "A" });
    const b = await seedTravel({ name: "B" });
    await prisma.source.create({
      data: { travelId: b.id, sourceType: "text", title: "s", rawText: "x" },
    });
    const list = await listTravels();
    expect(list[0].name).toBe("B");
    expect(list.find((t) => t.name === "B")?.sourceCount).toBe(1);
    expect(list.find((t) => t.name === "A")?.sourceCount).toBe(0);
    expect(a.id).not.toBe(b.id);
  });
});

describe("M1 · 概览双维度进度", () => {
  it("全新旅行：两项进度都是 0，且空白天全部列出", async () => {
    const t = await seedTravel();
    const o = await getOverview(t.id);
    expect(o.planning.percent).toBe(0);
    expect(o.completeness.overall).toBe(0);
    expect(o.completeness.emptyDays).toHaveLength(5);
    expect(o.stats.totalDays).toBe(5);
    expect(o.hasActiveItinerary).toBe(false);
  });

  it("资料+资源+行程齐备时规划进度 100%", async () => {
    const t = await seedTravel();
    await prisma.source.create({
      data: { travelId: t.id, sourceType: "text", title: "s", status: "done", rawText: "x" },
    });
    await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
      },
    });
    const itinerary = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });
    // 空行程不算「有行程」（见 m13），这里补一条项目才是真的齐备
    await prisma.activity.create({
      data: {
        itineraryId: itinerary.id,
        title: "清水寺",
        category: "attraction",
        travelDate: t.startDate,
      },
    });
    const o = await getOverview(t.id);
    expect(o.planning.percent).toBe(100);
    expect(o.planning.stages.every((s) => s.done)).toBe(true);
  });

  it("统计想去/已安排资源数", async () => {
    const t = await seedTravel();
    for (const [name, status] of [
      ["A", "want"],
      ["B", "want"],
      ["C", "scheduled"],
    ] as const) {
      await prisma.resource.create({
        data: {
          travelId: t.id,
          name,
          nameNormalized: name,
          category: "attraction",
          userStatus: status,
        },
      });
    }
    const o = await getOverview(t.id);
    expect(o.stats.wantCount).toBe(2);
    expect(o.stats.scheduledCount).toBe(1);
    expect(o.stats.resourceCount).toBe(3);
  });
});

describe("M1 · 进度算法纯函数", () => {
  it("规划进度按 3 阶段等权", () => {
    expect(
      computePlanningProgress({ doneSourceCount: 0, resourceCount: 0, hasActiveItinerary: false })
        .percent
    ).toBe(0);
    expect(
      computePlanningProgress({ doneSourceCount: 1, resourceCount: 0, hasActiveItinerary: false })
        .percent
    ).toBe(33);
    expect(
      computePlanningProgress({ doneSourceCount: 1, resourceCount: 2, hasActiveItinerary: false })
        .percent
    ).toBe(67);
  });

  it("完整度：空白天不得因「无待确认」而得分", () => {
    const c = computeCompleteness(
      ["2026-04-01", "2026-04-02"],
      [{ travelDate: "2026-04-01", status: "pending" }],
      []
    );
    expect(c.days[0].score).toBe(40); // 有安排 40，待确认不给 30
    expect(c.days[1].score).toBe(0);
    expect(c.emptyDays).toEqual(["2026-04-02"]);
  });

  it("完整度：住宿覆盖到退房日前一天，退房当天不计", () => {
    const c = computeCompleteness(
      ["2026-04-01", "2026-04-02", "2026-04-03"],
      [],
      [{ recordType: "hotel", checkInDate: "2026-04-01", checkOutDate: "2026-04-03" }]
    );
    expect(c.days[0].hasLodging).toBe(true);
    expect(c.days[1].hasLodging).toBe(true);
    expect(c.days[2].hasLodging).toBe(false);
  });

  it("完整度：交通按出发/到达日归属", () => {
    const c = computeCompleteness(
      ["2026-04-01", "2026-04-02"],
      [],
      [
        {
          recordType: "transport",
          departureTime: "2026-04-02 08:00",
          arrivalTime: "2026-04-02 11:30",
        },
      ]
    );
    expect(c.days[0].hasLodging).toBe(false);
    expect(c.days[1].hasLodging).toBe(true);
  });
});
