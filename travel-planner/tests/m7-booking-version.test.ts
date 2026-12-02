import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import {
  createBooking,
  listBookings,
  updateBooking,
  deleteBooking,
  getBookingsOnDate,
} from "@/lib/services/booking";
import {
  createSnapshot,
  listVersions,
  getVersionDetail,
  restoreVersion,
  diffSnapshots,
} from "@/lib/services/version";
import { createItinerary, activateItinerary, getItinerary } from "@/lib/services/itinerary";

const D1 = "2026-04-01";
const D2 = "2026-04-02";

beforeEach(async () => {
  await resetDb();
});

describe("M7 · 交通与住宿记录", () => {
  it("记录航班并归类到交通", async () => {
    const t = await seedTravel();
    const b = await createBooking(t.id, {
      recordType: "transport",
      name: "MU515",
      transportType: "航班",
      departureLocation: "上海浦东",
      arrivalLocation: "大阪关西",
      departureTime: "2026-04-01 08:30",
      arrivalTime: "2026-04-01 12:10",
    });
    expect(b.recordType).toBe("transport");

    const list = await listBookings(t.id);
    expect(list.transport).toHaveLength(1);
    expect(list.hotel).toHaveLength(0);
    expect(list.transport[0].name).toBe("MU515");
  });

  it("记录酒店并校验退房晚于入住", async () => {
    const t = await seedTravel();
    await expect(
      createBooking(t.id, {
        recordType: "hotel",
        name: "京都格兰酒店",
        checkInDate: "2026-04-03",
        checkOutDate: "2026-04-03",
      })
    ).rejects.toThrow(/退房日期/);

    const b = await createBooking(t.id, {
      recordType: "hotel",
      name: "京都格兰酒店",
      checkInDate: "2026-04-01",
      checkOutDate: "2026-04-03",
      address: "京都市下京区",
    });
    expect(b.checkInDate).toBe("2026-04-01");
  });

  it("到达时间早于出发时间被拒绝", async () => {
    const t = await seedTravel();
    await expect(
      createBooking(t.id, {
        recordType: "transport",
        name: "新干线",
        departureTime: "2026-04-02 15:00",
        arrivalTime: "2026-04-02 13:00",
      })
    ).rejects.toThrow(/到达时间/);
  });

  it("非法时间格式被拒绝", async () => {
    const t = await seedTravel();
    await expect(
      createBooking(t.id, {
        recordType: "transport",
        name: "X",
        departureTime: "4月1日 8点",
      })
    ).rejects.toThrow(/格式/);
  });

  it("可以修改与删除", async () => {
    const t = await seedTravel();
    const b = await createBooking(t.id, {
      recordType: "transport",
      name: "MU515",
      notes: "靠窗",
    });
    const updated = await updateBooking(b.id, { name: "MU516", notes: "改签" });
    expect(updated.name).toBe("MU516");

    await deleteBooking(b.id);
    expect(await prisma.booking.count()).toBe(0);
  });

  it("按日期取当日交通与住宿", async () => {
    const t = await seedTravel();
    await createBooking(t.id, {
      recordType: "transport",
      name: "MU515",
      departureTime: "2026-04-01 08:30",
      arrivalTime: "2026-04-01 12:10",
    });
    await createBooking(t.id, {
      recordType: "hotel",
      name: "酒店A",
      checkInDate: "2026-04-01",
      checkOutDate: "2026-04-03",
    });

    const d1 = await getBookingsOnDate(t.id, D1);
    expect(d1.transport).toHaveLength(1);
    expect(d1.hotel).toHaveLength(1);

    const d2 = await getBookingsOnDate(t.id, D2);
    expect(d2.transport).toHaveLength(0);
    expect(d2.hotel).toHaveLength(1);

    const d3 = await getBookingsOnDate(t.id, "2026-04-03");
    expect(d3.hotel).toHaveLength(0);
  });
});

describe("M7 · 历史版本", () => {
  async function seedWithVersions() {
    const travel = await seedTravel();
    const itinerary = await createItinerary(travel.id, { name: "正式行程" });
    await activateItinerary(itinerary.id);

    const a = await prisma.activity.create({
      data: {
        itineraryId: itinerary.id,
        title: "清水寺",
        category: "attraction",
        travelDate: D1,
        startTime: "09:00",
        endTime: "10:30",
      },
    });
    await prisma.activity.create({
      data: {
        itineraryId: itinerary.id,
        title: "伏见稻荷",
        category: "attraction",
        travelDate: D2,
      },
    });

    const v1 = await createSnapshot(travel.id, itinerary.id, "initial", "首次生成");
    return { travel, itinerary, v1, activityId: a.id };
  }

  it("版本列表带编号与项目数", async () => {
    const { travel } = await seedWithVersions();
    const versions = await listVersions(travel.id);
    expect(versions).toHaveLength(1);
    expect(versions[0].versionNumber).toBe(1);
    expect(versions[0].activityCount).toBe(2);
    expect(versions[0].readable).toBe(true);
  });

  it("恢复版本会生成新版本，且不删除原有历史", async () => {
    const { travel, itinerary, v1, activityId } = await seedWithVersions();

    await prisma.activity.update({
      where: { id: activityId },
      data: { title: "清水寺（改）", startTime: "14:00", endTime: "16:00" },
    });
    await createSnapshot(travel.id, itinerary.id, "manual", "手动调整");

    const restore = await restoreVersion(v1.id);

    expect(restore.versionNumber).toBe(3);
    expect(restore.activityCount).toBe(2);

    const versions = await listVersions(travel.id);
    expect(versions).toHaveLength(3);
    expect(versions.map((v) => v.versionNumber).sort()).toEqual([1, 2, 3]);

    const active = await prisma.itinerary.findFirst({
      where: { travelId: travel.id, status: "active" },
    });
    expect(active?.id).toBe(restore.itineraryId);
    expect(active?.id).not.toBe(itinerary.id);

    const view = await getItinerary(restore.itineraryId);
    const titles = view.days.flatMap((d) => d.activities.map((a) => a.title));
    expect(titles).toContain("清水寺");
    expect(titles).not.toContain("清水寺（改）");

    const old = await prisma.planVersion.findUnique({ where: { id: v1.id } });
    expect(old).not.toBeNull();
  });

  it("恢复后旧正式行程变为归档状态", async () => {
    const { travel, itinerary, v1 } = await seedWithVersions();
    await restoreVersion(v1.id);

    const rows = await prisma.itinerary.findMany({ where: { travelId: travel.id } });
    const archived = rows.find((r) => r.id === itinerary.id);
    expect(archived?.status).toBe("archived");
    expect(rows.filter((r) => r.status === "active")).toHaveLength(1);
  });

  it("恢复时关联资源已被删除则置空，不报错", async () => {
    const { travel, itinerary, v1 } = await seedWithVersions();
    const r = await prisma.resource.create({
      data: {
        travelId: travel.id,
        name: "金阁寺",
        nameNormalized: "金阁寺",
        category: "attraction",
      },
    });
    await prisma.activity.create({
      data: {
        itineraryId: itinerary.id,
        resourceId: r.id,
        title: "金阁寺",
        category: "attraction",
        travelDate: D1,
      },
    });
    await createSnapshot(travel.id, itinerary.id, "manual", "加了一个资源");
    await prisma.resource.delete({ where: { id: r.id } });

    const restore = await restoreVersion(v1.id);
    const rows = await prisma.activity.findMany({
      where: { itineraryId: restore.itineraryId },
    });
    expect(rows.every((row) => row.resourceId === null)).toBe(true);
  });

  it("版本详情可解析快照", async () => {
    const { v1 } = await seedWithVersions();
    const detail = await getVersionDetail(v1.id);
    expect(detail.snapshot.travel.startDate).toBe("2026-04-01");
    expect(detail.snapshot.activities).toHaveLength(2);
  });

  it("版本对比能识别新增、删除与修改", async () => {
    const { travel, itinerary, v1 } = await seedWithVersions();
    const acts = await prisma.activity.findMany({ where: { itineraryId: itinerary.id } });
    await prisma.activity.delete({ where: { id: acts[1].id } });
    await prisma.activity.update({
      where: { id: acts[0].id },
      data: { startTime: "15:00" },
    });
    await prisma.activity.create({
      data: {
        itineraryId: itinerary.id,
        title: "金阁寺",
        category: "attraction",
        travelDate: "2026-04-03",
      },
    });
    const v2 = await createSnapshot(travel.id, itinerary.id, "manual", "一轮修改");

    const d1 = await getVersionDetail(v1.id);
    const d2 = await getVersionDetail(v2.id);
    const entries = diffSnapshots(d1.snapshot, d2.snapshot);

    expect(entries.find((e) => e.title === "金阁寺")?.type).toBe("added");
    expect(entries.find((e) => e.title === "伏见稻荷")?.type).toBe("removed");
    expect(entries.find((e) => e.title === "清水寺")?.changedFields).toContain("开始时间");
  });

  it("快照数据损坏时给出明确错误而不是崩溃", async () => {
    const { travel, itinerary } = await seedWithVersions();
    const bad = await prisma.planVersion.create({
      data: {
        travelId: travel.id,
        itineraryId: itinerary.id,
        versionNumber: 99,
        snapshotData: "{broken",
        changeDescription: "损坏",
        changeType: "manual",
      },
    });
    await expect(getVersionDetail(bad.id)).rejects.toThrow(/损坏/);
  });
});
