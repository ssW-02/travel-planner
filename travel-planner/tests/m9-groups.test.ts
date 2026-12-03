import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import {
  assignTravelGroup,
  createGroup,
  deleteGroup,
  getHomeGroups,
  listGroups,
  updateGroup,
} from "@/lib/services/group";
import { createTravel, listTravels } from "@/lib/services/travel";

beforeEach(async () => {
  await resetDb();
});

describe("问题二 · 分组 CRUD", () => {
  it("可以新建分组，名称会去掉首尾空格，图标缺省为 folder", async () => {
    const g = await createGroup({ name: "  日本  " });
    expect(g.name).toBe("日本");
    expect(g.icon).toBe("folder");
    expect(g.travelCount).toBe(0);
    expect((await listGroups())).toHaveLength(1);
  });

  it("名称为空或过长时报中文错误", async () => {
    await expect(createGroup({ name: "   " })).rejects.toThrow(/分组名称不能为空/);
    await expect(createGroup({ name: "一".repeat(30) })).rejects.toThrow(/不能超过/);
  });

  it("非法图标回退为 folder，合法图标原样保存", async () => {
    const a = await createGroup({ name: "A", icon: "plane" });
    expect(a.icon).toBe("plane");
    const b = await createGroup({ name: "B", icon: "not-an-icon" });
    expect(b.icon).toBe("folder");
  });

  it("分组按 sortOrder 排序，新建的排在最后", async () => {
    const a = await createGroup({ name: "A" });
    const b = await createGroup({ name: "B" });
    expect((await listGroups()).map((g) => g.name)).toEqual(["A", "B"]);
    expect(b.sortOrder).toBeGreaterThan(a.sortOrder);
  });

  it("可以改名、换图标、调整排序", async () => {
    const g = await createGroup({ name: "旧名字" });
    const updated = await updateGroup(g.id, { name: "新名字", icon: "mountain", sortOrder: 9 });
    expect(updated.name).toBe("新名字");
    expect(updated.icon).toBe("mountain");
    expect((await listGroups())[0].sortOrder).toBe(9);
  });

  it("改不存在的分组返回 404", async () => {
    await expect(updateGroup("cl_missing", { name: "x" })).rejects.toThrow(/不存在/);
  });
});

describe("问题二 · 旅行归属分组", () => {
  it("新建旅行可以直接指定分组", async () => {
    const g = await createGroup({ name: "日本" });
    const travel = await createTravel({
      ...baseInput(),
      groupId: g.id,
    });
    expect(travel.groupId).toBe(g.id);

    const groups = await listGroups();
    expect(groups[0].travelCount).toBe(1);
  });

  it("指定不存在的分组会被拒绝", async () => {
    await expect(
      createTravel({ ...baseInput(), groupId: "cl_missing" })
    ).rejects.toThrow(/分组不存在/);
  });

  it("可以把旅行移入/移出分组", async () => {
    const g = await createGroup({ name: "日本" });
    const t = await seedTravel();

    await assignTravelGroup(t.id, g.id);
    expect((await listTravels()).find((x) => x.id === t.id)?.groupId).toBe(g.id);

    await assignTravelGroup(t.id, null);
    expect((await listTravels()).find((x) => x.id === t.id)?.groupId).toBeNull();
  });

  it("删除分组只解除归属，不删旅行", async () => {
    const g = await createGroup({ name: "日本" });
    const t = await seedTravel({ name: "京都五日" });
    await assignTravelGroup(t.id, g.id);

    const res = await deleteGroup(g.id);
    expect(res.ungroupedTravels).toBe(1);

    expect(await prisma.travelGroup.count()).toBe(0);
    const after = await prisma.travel.findUnique({ where: { id: t.id } });
    expect(after).not.toBeNull();
    expect(after?.groupId).toBeNull();
    expect((await listTravels()).map((x) => x.name)).toEqual(["京都五日"]);
  });

  it("首页数据把分组和旅行一次返回，并带上资料/资源数量", async () => {
    const g = await createGroup({ name: "日本" });
    const t = await seedTravel();
    await assignTravelGroup(t.id, g.id);
    await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
      },
    });

    const home = await getHomeGroups();
    expect(home.groups).toHaveLength(1);
    expect(home.groups[0].travelCount).toBe(1);
    expect(home.travels).toHaveLength(1);
    expect(home.travels[0]).toMatchObject({
      id: t.id,
      groupId: g.id,
      resourceCount: 1,
      hasActiveItinerary: false,
    });
  });
});

function baseInput() {
  return {
    name: "测试旅行",
    destination: "日本·京都",
    startDate: "2026-04-01",
    endDate: "2026-04-03",
    travelerCount: 2,
  };
}
