import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { checkConsistency, isSnapshotReadable } from "@/lib/services/consistency";
import { buildSnapshot, createSnapshot } from "@/lib/services/version";
import { resetDb, seedTravel } from "./helpers";

/**
 * 巡检误报修复：快照结构是 { travel, itinerary, activities, capturedAt }，
 * 早期判断按 { days: [...] } 校验，导致所有健康版本都被报成「已损坏」。
 */

beforeEach(async () => {
  await resetDb();
});

async function seedItineraryWithActivity(travelId: string) {
  const it = await prisma.itinerary.create({
    data: { travelId, name: "我的行程", status: "active" },
  });
  await prisma.activity.create({
    data: {
      itineraryId: it.id,
      title: "清水寺",
      category: "attraction",
      travelDate: "2026-04-01",
      sortOrder: 0,
    },
  });
  return it;
}

describe("快照可读性判定", () => {
  it("真实 buildSnapshot 产出的快照可读", async () => {
    const t = await seedTravel();
    const it = await seedItineraryWithActivity(t.id);
    const snap = await buildSnapshot(t.id, it.id);

    expect(isSnapshotReadable(JSON.stringify(snap))).toBe(true);
  });

  it("没有安排任何项目的行程，快照依然可读", async () => {
    const t = await seedTravel();
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "空行程", status: "draft" },
    });
    const snap = await buildSnapshot(t.id, it.id);
    expect(snap.activities).toEqual([]);
    expect(isSnapshotReadable(JSON.stringify(snap))).toBe(true);
  });

  it("非法 JSON、数组、缺字段都判为不可读", () => {
    expect(isSnapshotReadable("{不是 json")).toBe(false);
    expect(isSnapshotReadable("[]")).toBe(false);
    expect(isSnapshotReadable("null")).toBe(false);
    expect(isSnapshotReadable("")).toBe(false);
    expect(isSnapshotReadable(null)).toBe(false);
    // 旧结构（只有 days）不再被当作合法，避免另一个方向误判
    expect(isSnapshotReadable(JSON.stringify({ days: [] }))).toBe(false);
    // 缺 activities
    expect(
      isSnapshotReadable(JSON.stringify({ travel: { id: "t1" }, itinerary: { id: "i1" } }))
    ).toBe(false);
  });
});

describe("巡检不再误报健康版本", () => {
  it("建过版本的旅行不会出现 unparseable_version", async () => {
    const t = await seedTravel();
    const it = await seedItineraryWithActivity(t.id);
    await createSnapshot(t.id, it.id, "manual", "初始版本");

    const report = await checkConsistency();
    const bad = report.issues.filter((i) => i.code === "unparseable_version");
    expect(bad).toEqual([]);
  });

  it("真正损坏的快照仍然会被报出来", async () => {
    const t = await seedTravel();
    const it = await seedItineraryWithActivity(t.id);
    const v = await createSnapshot(t.id, it.id, "manual", "初始版本");
    await prisma.planVersion.update({ where: { id: v.id }, data: { snapshotData: "{坏数据" } });

    const report = await checkConsistency();
    const bad = report.issues.filter((i) => i.code === "unparseable_version");
    expect(bad).toHaveLength(1);
    expect(bad[0].entityId).toBe(v.id);
    expect(report.ok).toBe(false);
  });
});
