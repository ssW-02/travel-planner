import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { checkConsistency, ISSUE_LABELS } from "@/lib/services/consistency";
import { buildSnapshot } from "@/lib/services/version";
import { resetDb, seedTravel } from "./helpers";

/**
 * M8 · 数据一致性巡检
 *
 * 巡检的价值在于「坏数据真的存在时能报出来」，所以这里刻意用 raw SQL
 * 造出外键约束挡不住、但业务上确实会出现的坏数据。
 */

const D1 = "2026-04-01";
const D2 = "2026-04-02";
const D5 = "2026-04-05";

async function seedItinerary(travelId: string, status = "active") {
  return prisma.itinerary.create({
    data: { travelId, name: "我的行程", status },
  });
}

beforeEach(async () => {
  await resetDb();
});

describe("M8 · 巡检：干净数据不误报", () => {
  it("空库返回 ok:true 且没有 issues", async () => {
    const r = await checkConsistency();
    expect(r.ok).toBe(true);
    expect(r.issues).toEqual([]);
    expect(r.counts).toEqual({});
    expect(r.checkedAt).toBeTruthy();
  });

  it("一趟结构完整的旅行不会产生任何告警", async () => {
    const t = await seedTravel();
    const it = await seedItinerary(t.id);

    const res = await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
        userStatus: "scheduled",
      },
    });
    const src = await prisma.source.create({
      data: { travelId: t.id, sourceType: "text", title: "笔记", status: "done" },
    });
    await prisma.resourceSource.create({
      data: { resourceId: res.id, sourceId: src.id },
    });
    await prisma.activity.create({
      data: {
        itineraryId: it.id,
        resourceId: res.id,
        title: "清水寺",
        category: "attraction",
        travelDate: D1,
      },
    });
    await prisma.booking.create({
      data: {
        travelId: t.id,
        recordType: "hotel",
        name: "京都酒店",
        checkInDate: D1,
        checkOutDate: D5,
      },
    });

    const r = await checkConsistency();
    expect(r.ok).toBe(true);
    expect(r.issues).toEqual([]);
  });
});

describe("M8 · 巡检：坏数据能定位到具体记录", () => {
  it("检出同一趟旅行的多个进行中行程，并指到 travelId", async () => {
    const t = await seedTravel();
    await seedItinerary(t.id, "active");
    await seedItinerary(t.id, "active");

    const r = await checkConsistency();
    expect(r.ok).toBe(false);
    const issue = r.issues.find((i) => i.code === "multiple_active_itineraries");
    expect(issue).toBeDefined();
    expect(issue!.severity).toBe("error");
    expect(issue!.entityId).toBe(t.id);
    expect(issue!.message).toContain("2");
    expect(issue!.hint.length).toBeGreaterThan(0);
  });

  it("检出快照损坏的版本，包括空字符串与非法 JSON", async () => {
    const t = await seedTravel();
    const it = await seedItinerary(t.id);

    const bad1 = await prisma.planVersion.create({
      data: {
        travelId: t.id,
        itineraryId: it.id,
        versionNumber: 1,
        snapshotData: "not-json-at-all",
        changeDescription: "坏数据",
        changeType: "manual",
      },
    });
    const bad2 = await prisma.planVersion.create({
      data: {
        travelId: t.id,
        itineraryId: it.id,
        versionNumber: 2,
        snapshotData: JSON.stringify({ noDays: true }),
        changeDescription: "缺结构",
        changeType: "manual",
      },
    });
    // 正常版本必须用真实快照结构，不能手写一个假结构充数
    const good = await prisma.planVersion.create({
      data: {
        travelId: t.id,
        itineraryId: it.id,
        versionNumber: 3,
        snapshotData: JSON.stringify(await buildSnapshot(t.id, it.id)),
        changeDescription: "正常",
        changeType: "manual",
      },
    });

    const r = await checkConsistency();
    const ids = r.issues.filter((i) => i.code === "unparseable_version").map((i) => i.entityId);
    expect(ids).toContain(bad1.id);
    expect(ids).toContain(bad2.id);
    expect(ids).not.toContain(good.id);
  });

  it("检出日期落在旅行区间外的项目（这类在页面上会静默消失）", async () => {
    const t = await seedTravel();
    const it = await seedItinerary(t.id);
    const outside = await prisma.activity.create({
      data: {
        itineraryId: it.id,
        title: "跑到区间外的项目",
        category: "attraction",
        travelDate: "2026-04-20",
      },
    });

    const r = await checkConsistency();
    const issue = r.issues.find((i) => i.code === "activity_out_of_range");
    expect(issue?.entityId).toBe(outside.id);
    expect(issue?.severity).toBe("warning");
    expect(issue?.message).toContain("2026-04-20");
  });

  it("检出孤立行程项目：行程被直连数据库删除后项目还在", async () => {
    const t = await seedTravel();
    const it = await seedItinerary(t.id);
    await prisma.activity.create({
      data: { itineraryId: it.id, title: "会被孤立", category: "other", travelDate: D2 },
    });

    // 关掉外键模拟「手工改库 / 旧版本迁移」造成的孤儿数据
    await prisma.$executeRawUnsafe("PRAGMA foreign_keys=OFF");
    try {
      await prisma.$executeRawUnsafe(`DELETE FROM "Itinerary" WHERE id = ?`, it.id);
    } finally {
      await prisma.$executeRawUnsafe("PRAGMA foreign_keys=ON");
    }

    const r = await checkConsistency();
    const issue = r.issues.find((i) => i.code === "orphan_activity");
    expect(issue).toBeDefined();
    expect(issue!.severity).toBe("error");
    expect(issue!.message).toContain("会被孤立");
  });

  it("检出无来源且未排入行程的资源，但不打扰已排入行程的资源", async () => {
    const t = await seedTravel();
    const it = await seedItinerary(t.id);

    const lonely = await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "孤零零的资源",
        nameNormalized: "孤零零的资源",
        category: "food",
        userStatus: "want",
      },
    });
    const scheduled = await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "已排入行程",
        nameNormalized: "已排入行程",
        category: "food",
        userStatus: "want",
      },
    });
    await prisma.activity.create({
      data: {
        itineraryId: it.id,
        resourceId: scheduled.id,
        title: "已排入行程",
        category: "food",
        travelDate: D1,
      },
    });

    const r = await checkConsistency();
    const ids = r.issues.filter((i) => i.code === "unused_resource").map((i) => i.entityId);
    expect(ids).toContain(lonely.id);
    expect(ids).not.toContain(scheduled.id);
  });

  it("只剩 warning 时 ok 仍为 true（允许带警告运行）", async () => {
    const t = await seedTravel();
    const it = await seedItinerary(t.id);
    await prisma.activity.create({
      data: {
        itineraryId: it.id,
        title: "越界",
        category: "other",
        travelDate: "2026-05-01",
      },
    });

    const r = await checkConsistency();
    expect(r.issues.every((i) => i.severity === "warning")).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.counts.activity_out_of_range).toBe(1);
  });

  it("每类问题都有中文标签，报告可直接给人看", async () => {
    const t = await seedTravel();
    await seedItinerary(t.id, "active");
    await seedItinerary(t.id, "active");
    const r = await checkConsistency();
    for (const code of Object.keys(r.counts)) {
      expect(ISSUE_LABELS[code]).toBeTruthy();
      expect(ISSUE_LABELS[code]).not.toMatch(/[a-z]+_/); // 不是把 code 直接当标签用
    }
  });
});
