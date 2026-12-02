import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import {
  createResource,
  listResources,
  updateResource,
  deleteResource,
  findDuplicates,
  mergeResources,
  getResourceDetail,
} from "@/lib/services/resource";

beforeEach(async () => {
  await resetDb();
});

async function addResource(
  travelId: string,
  name: string,
  extra: Partial<{ category: string; userStatus: string; address: string; description: string }> = {}
) {
  return createResource(travelId, {
    name,
    category: extra.category ?? "attraction",
    address: extra.address ?? null,
    description: extra.description ?? null,
    userStatus: extra.userStatus,
  });
}

describe("M4 · 资源创建与筛选", () => {
  it("创建时生成归一化名称，默认状态为想去", async () => {
    const t = await seedTravel();
    const r = await addResource(t.id, " 清水寺 ");
    expect(r.name).toBe("清水寺");
    expect(r.nameNormalized).toBe("清水寺");
    expect(r.userStatus).toBe("want");
  });

  it("按分类筛选", async () => {
    const t = await seedTravel();
    await addResource(t.id, "清水寺", { category: "attraction" });
    await addResource(t.id, "一兰拉面", { category: "food" });
    expect(await listResources(t.id, { category: "food" })).toHaveLength(1);
    expect(await listResources(t.id, { category: "all" })).toHaveLength(2);
  });

  it("按状态筛选", async () => {
    const t = await seedTravel();
    await addResource(t.id, "A", { userStatus: "want" });
    await addResource(t.id, "B", { userStatus: "skipped" });
    const skipped = await listResources(t.id, { status: "skipped" });
    expect(skipped).toHaveLength(1);
    expect(skipped[0].name).toBe("B");
  });

  it("关键词可搜索名称与地址", async () => {
    const t = await seedTravel();
    await addResource(t.id, "清水寺", { address: "京都府京都市东山区" });
    await addResource(t.id, "金阁寺", { address: "京都府京都市北区" });
    expect(await listResources(t.id, { q: "清水" })).toHaveLength(1);
    expect(await listResources(t.id, { q: "北区" })).toHaveLength(1);
    expect(await listResources(t.id, { q: "寺" })).toHaveLength(2);
  });

  it("改名后归一化名称同步更新", async () => {
    const t = await seedTravel();
    const r = await addResource(t.id, "清水寺");
    const updated = await updateResource(r.id, { name: "清水寺（本堂）" });
    expect(updated.nameNormalized).toBe("清水寺本堂");
  });

  it("详情包含来源与行程引用数", async () => {
    const t = await seedTravel();
    const r = await addResource(t.id, "清水寺");
    const s = await prisma.source.create({
      data: { travelId: t.id, sourceType: "text", title: "攻略", rawText: "x" },
    });
    await prisma.resourceSource.create({
      data: { resourceId: r.id, sourceId: s.id, quote: "第一天去清水寺" },
    });
    const detail = await getResourceDetail(r.id);
    expect(detail.sourceLinks).toHaveLength(1);
    expect(detail.sourceLinks[0].title).toBe("攻略");
    expect(detail.sourceLinks[0].quote).toBe("第一天去清水寺");
  });
});

describe("M4 · 资源状态与行程状态解耦（PRD 5.4 硬要求）", () => {
  it("把已安排资源改为暂不考虑，不会删除或修改行程项目", async () => {
    const t = await seedTravel();
    const r = await addResource(t.id, "清水寺", { userStatus: "scheduled" });
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });
    const act = await prisma.activity.create({
      data: {
        itineraryId: it.id,
        resourceId: r.id,
        title: "清水寺",
        category: "attraction",
        travelDate: "2026-04-01",
        isLocked: true,
      },
    });

    await updateResource(r.id, { userStatus: "skipped" });

    const after = await prisma.activity.findUnique({ where: { id: act.id } });
    expect(after).not.toBeNull();
    expect(after?.resourceId).toBe(r.id);
    expect(after?.isLocked).toBe(true);
    expect(after?.updatedAt.getTime()).toBe(act.updatedAt.getTime());
    expect(await prisma.activity.count()).toBe(1);
  });

  it("删除资源只解除关联，行程项目本身保留", async () => {
    const t = await seedTravel();
    const r = await addResource(t.id, "清水寺");
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });
    const act = await prisma.activity.create({
      data: {
        itineraryId: it.id,
        resourceId: r.id,
        title: "清水寺",
        category: "attraction",
        travelDate: "2026-04-01",
      },
    });

    await deleteResource(r.id);

    const after = await prisma.activity.findUnique({ where: { id: act.id } });
    expect(after).not.toBeNull();
    expect(after?.resourceId).toBeNull();
    expect(after?.title).toBe("清水寺");
  });
});

describe("M4 · 去重提示与合并", () => {
  it("同名资源被标记为疑似重复", async () => {
    const t = await seedTravel();
    await addResource(t.id, "清水寺");
    await addResource(t.id, "清水寺 ");
    await addResource(t.id, "金阁寺");

    const dups = await findDuplicates(t.id);
    expect(dups).toHaveLength(1);
    expect(dups[0].resources).toHaveLength(2);
  });

  it("没有重复时返回空数组", async () => {
    const t = await seedTravel();
    await addResource(t.id, "清水寺");
    expect(await findDuplicates(t.id)).toEqual([]);
  });

  it("合并后来源合并、行程引用转移、被合并记录删除", async () => {
    const t = await seedTravel();
    const a = await addResource(t.id, "清水寺");
    const b = await addResource(t.id, "清水寺");
    const s1 = await prisma.source.create({
      data: { travelId: t.id, sourceType: "text", title: "攻略1", rawText: "x" },
    });
    const s2 = await prisma.source.create({
      data: { travelId: t.id, sourceType: "text", title: "攻略2", rawText: "x" },
    });
    await prisma.resourceSource.create({ data: { resourceId: a.id, sourceId: s1.id } });
    await prisma.resourceSource.create({ data: { resourceId: b.id, sourceId: s2.id } });

    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "行程", status: "active" },
    });
    const act = await prisma.activity.create({
      data: {
        itineraryId: it.id,
        resourceId: b.id,
        title: "清水寺",
        category: "attraction",
        travelDate: "2026-04-01",
      },
    });

    const res = await mergeResources(a.id, [b.id]);

    expect(res.mergedCount).toBe(1);
    expect(res.movedActivities).toBe(1);
    expect(await prisma.resource.count()).toBe(1);

    const links = await prisma.resourceSource.findMany({ where: { resourceId: a.id } });
    expect(links).toHaveLength(2);

    const moved = await prisma.activity.findUnique({ where: { id: act.id } });
    expect(moved?.resourceId).toBe(a.id);
    expect(await prisma.activity.count()).toBe(1);
  });

  it("合并时用被合并记录补齐主记录空字段", async () => {
    const t = await seedTravel();
    const a = await addResource(t.id, "清水寺");
    const b = await addResource(t.id, "清水寺", {
      address: "京都府京都市东山区",
      description: "补全的描述",
    });
    const res = await mergeResources(a.id, [b.id]);
    expect(res.resource.address).toBe("京都府京都市东山区");
    expect(res.resource.description).toBe("补全的描述");
  });

  it("不允许跨旅行合并", async () => {
    const t1 = await seedTravel({ name: "T1" });
    const t2 = await seedTravel({ name: "T2" });
    const a = await addResource(t1.id, "清水寺");
    const b = await addResource(t2.id, "清水寺");
    await expect(mergeResources(a.id, [b.id])).rejects.toThrow(/同一旅行/);
  });

  it("只合并自己时报错", async () => {
    const t = await seedTravel();
    const a = await addResource(t.id, "清水寺");
    await expect(mergeResources(a.id, [a.id])).rejects.toThrow(/至少选择/);
  });
});
