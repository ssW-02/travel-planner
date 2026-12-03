import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "./helpers";
import { FakeClient, act, day, planPayload } from "./fake-ai";

import { createTravel, getTravel, getOverview } from "@/lib/services/travel";
import {
  createTextSource,
  createImageSource,
  createUrlSource,
} from "@/lib/services/source";
import {
  extractSource,
  getExtraction,
  updateExtractedItem,
  confirmExtraction,
} from "@/lib/services/extract";
import { listResources, updateResource } from "@/lib/services/resource";
import {
  generatePlan,
  getProposalDiff,
  applyProposal,
  discardProposal,
  getActiveItinerary,
} from "@/lib/services/plan";
import {
  getItinerary,
  createActivity,
  updateActivity,
  deleteActivity,
  moveActivity,
} from "@/lib/services/itinerary";
import {
  createSnapshot,
  listVersions,
  restoreVersion,
  getVersionDetail,
} from "@/lib/services/version";

/**
 * M8 · PRD 第十一章 6 个验收场景（自动化版）
 *
 * 这些用例按用户真实操作顺序串起来跑，目的是抓「单个模块都对、连起来不对」的问题：
 * 服务层单测无法覆盖跨模块的状态流转，比如生成方案后版本号怎么走、恢复版本后
 * active 行程是否唯一。
 */

const D1 = "2026-04-01";
const D2 = "2026-04-02";
const D3 = "2026-04-03";
const D4 = "2026-04-04";
const D5 = "2026-04-05";

const travelInput = {
  name: "日本关西 5 日游",
  destination: "日本·大阪/京都",
  startDate: D1,
  endDate: D5,
  travelerCount: 2,
  budget: 12000,
  budgetType: "total" as const,
  preferences: ["景点为主", "自然风光"],
  travelPace: "normal" as const,
  specialRequirements: "不吃生食",
};

function extractPayload(names: { name: string; category?: string }[]) {
  return JSON.stringify({
    resources: names.map((n) => ({
      name: n.name,
      category: n.category ?? "attraction",
      address: "京都府",
      description: `${n.name}的简介`,
      recommendation_reason: "原文推荐",
      estimated_duration_min: 90,
      quote: `原文提到${n.name}`,
      confidence: 0.9,
    })),
    warnings: [],
  });
}

/** 1×1 PNG，足以通过图片类型与体积校验 */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function urlFetch(html: string) {
  return (async () =>
    new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    })) as unknown as typeof fetch;
}

beforeEach(async () => {
  await resetDb();
});

describe("验收场景一 · 从零创建旅行", () => {
  it("四必填 + 偏好落库，刷新后数据全在且概览统计正确", async () => {
    const created = await createTravel(travelInput);

    // 模拟 F5：完全重新读一次，不依赖内存状态
    const reloaded = await getTravel(created.id);
    expect(reloaded.name).toBe(travelInput.name);
    expect(reloaded.preferences).toEqual(["景点为主", "自然风光"]);
    expect(reloaded.days).toBe(5);

    const overview = await getOverview(created.id);
    expect(overview.stats.totalDays).toBe(5);
    expect(overview.stats.sourceCount).toBe(0);
    expect(overview.stats.resourceCount).toBe(0);
    expect(overview.planning.percent).toBe(0);
    expect(overview.completeness.emptyDays).toHaveLength(5);
    expect(overview.hasActiveItinerary).toBe(false);
  });

  it("结束日期早于开始日期被拒绝", async () => {
    await expect(
      createTravel({ ...travelInput, startDate: D5, endDate: D1 })
    ).rejects.toThrow(/结束日期/);
  });
});

describe("验收场景二 · 三种方式导入资料并整理", () => {
  it("图 + 文字 + 网址三条资料都能识别入库，同一地点合并出两个来源", async () => {
    const t = await createTravel(travelInput);

    // 文字
    const text = await createTextSource(t.id, {
      text: "第一天去清水寺，京都最古老的寺院，第一次去必看。",
      title: "京都攻略",
    });
    // 图片
    const image = await createImageSource(t.id, {
      buffer: TINY_PNG,
      mimeType: "image/png",
      filename: "截图.png",
    });
    // 网址
    const url = await createUrlSource(
      t.id,
      { url: "https://example.com/kyoto" },
      {
        fetchImpl: urlFetch(
          `<html><head><title>关西五日</title></head><body><article><h1>关西五日</h1><p>${"清水寺是必去的景点，伏见稻荷大社的千本鸟居也值得走一遍。".repeat(
            4
          )}</p></article></body></html>`
        ),
      }
    );

    expect(text.status).toBe("pending");
    expect(image.status).toBe("pending");
    expect(url.readable).toBe(true);

    // 文字资料识别出清水寺 + 鸭川
    await extractSource(text.id, {
      client: new FakeClient([
        extractPayload([
          { name: "清水寺" },
          { name: "鸭川", category: "other" },
        ]),
      ]),
    });
    // 图片资料也识别出清水寺 —— 用于验证同名合并
    await extractSource(image.id, {
      client: new FakeClient([extractPayload([{ name: "清水寺" }])]),
    });
    // 网址资料识别出伏见稻荷大社
    await extractSource(url.source.id, {
      client: new FakeClient([extractPayload([{ name: "伏见稻荷大社" }])]),
    });

    // 人工修正一条
    await updateExtractedItem(text.id, 1, {
      description: "晚上的鸭川很适合散步（已修正）",
    });
    const afterEdit = await getExtraction(text.id);
    expect(afterEdit.payload.resources[1].description).toContain("已修正");

    // 批量确认
    const c1 = await confirmExtraction(text.id, afterEdit.payload.resources);
    const c2 = await confirmExtraction(image.id, [
      { name: "清水寺", category: "attraction", quote: "截图里也有清水寺" },
    ]);
    const c3 = await confirmExtraction(url.source.id, [
      { name: "伏见稻荷大社", category: "attraction", quote: "千本鸟居" },
    ]);

    expect(c1.created).toBe(2);
    expect(c2.created).toBe(0);
    expect(c2.linked).toBe(1);
    expect(c3.created).toBe(1);

    const resources = await listResources(t.id);
    expect(resources).toHaveLength(3);

    const kiyomizu = resources.find((r) => r.name === "清水寺")!;
    expect(kiyomizu.sourceLinks).toHaveLength(2); // 文字 + 图片，同一资源两个来源
    expect(kiyomizu.sourceLinks.map((l) => l.sourceType).sort()).toEqual(["image", "text"]);
    expect(kiyomizu.userStatus).toBe("want");
  }, 40000);

  it("网址读取失败时不伪装成已识别资料", async () => {
    const t = await createTravel(travelInput);
    const failed = await createUrlSource(
      t.id,
      { url: "https://example.com/broken" },
      {
        fetchImpl: (async () =>
          new Response("not found", { status: 404 })) as unknown as typeof fetch,
      }
    );
    expect(failed.readable).toBe(false);
    expect(failed.source.status).toBe("failed");
    expect(failed.source.errorMessage).toBeTruthy();
    // 不能允许对失败资料发起识别
    await expect(
      extractSource(failed.source.id, { client: new FakeClient([]) })
    ).rejects.toThrow(/没有可识别的内容|重新导入/);
  }, 40000);
});

/** 场景一~三的合成流程：拿到一个「已有正式行程」的旅行 */
async function tripWithPlan() {
  const t = await createTravel(travelInput);

  const src = await createTextSource(t.id, {
    text: "京都可去清水寺、伏见稻荷、金阁寺，另外想留一天自由活动。",
    title: "攻略",
  });
  await extractSource(src.id, {
    client: new FakeClient([
      extractPayload([
        { name: "清水寺" },
        { name: "伏见稻荷" },
        { name: "金阁寺" },
      ]),
    ]),
  });
  const ext = await getExtraction(src.id);
  await confirmExtraction(src.id, ext.payload.resources);

  const resources = await listResources(t.id);
  const byName = new Map(resources.map((r) => [r.name, r]));
  // 应用方案后资源状态会从 want 变为 scheduled，先把「生成时的意图」固化下来
  const namedIds = ["清水寺", "伏见稻荷", "金阁寺"].map((n) => byName.get(n)!.id);

  const days = [
    day(D1, [act({ title: "清水寺", resource_id: byName.get("清水寺")!.id })]),
    day(D2, [act({ title: "伏见稻荷", resource_id: byName.get("伏见稻荷")!.id })]),
    day(D3, [act({ title: "金阁寺", resource_id: byName.get("金阁寺")!.id })]),
    day(D4, [act({ title: "自由活动", category: "rest", reason: "留白" })]),
    day(D5, [act({ title: "返程", category: "transport", start_time: "15:00" })]),
  ];

  const gen = await generatePlan(t.id, {
    client: new FakeClient([planPayload(days, { name: "关西经典" })]),
  });
  const applied = await applyProposal(gen.taskId);
  const itinerary = (await getActiveItinerary(t.id))!;

  return { t, gen, applied, itinerary, resources, byName, namedIds };
}

describe("验收场景三 · 生成行程", () => {
  it("方案覆盖全部旅行天数，只引用「想去」资源", async () => {
    const { t, gen, applied, itinerary, namedIds } = await tripWithPlan();

    // 应用阶段确实建了正式行程
    expect(applied.created).toBe(true);
    expect(applied.applied).toBe(5);

    // 覆盖全部 5 天
    const dates = new Set(itinerary.activities.map((a) => a.travelDate));
    expect([...dates].sort()).toEqual([D1, D2, D3, D4, D5]);

    // 只引用「想去」资源（应用后资源状态会变成 scheduled，用生成前的意图集合比对）
    const wantIds = new Set(namedIds);
    for (const a of itinerary.activities) {
      if (a.resourceId) expect(wantIds.has(a.resourceId)).toBe(true);
    }

    // 应用后：active 行程唯一，且自动存档 v1
    const actives = await prisma.itinerary.count({ where: { travelId: t.id, status: "active" } });
    expect(actives).toBe(1);
    const versions = await listVersions(t.id);
    expect(versions).toHaveLength(1);
    expect(versions[0].versionNumber).toBe(1);

    // 任务进入已应用状态，不能重复应用
    const task = await prisma.aiTask.findUnique({ where: { id: gen.taskId } });
    expect(task?.status).toBe("applied");
  }, 40000);
});

describe("验收场景四 · 手动编辑行程", () => {
  it("增、删、改时间、拖排序、拖到次日、锁定全部生效且刷新保持", async () => {
    const { t, itinerary } = await tripWithPlan();
    const itId = itinerary.id;

    // 增
    const added = await createActivity(itId, {
      title: "锦市场吃午饭",
      category: "food",
      travelDate: D1,
      startTime: "12:00",
      endTime: "13:00",
    });

    // 改时间
    const d1 = await getItinerary(itId);
    const kiyomizu = d1.days.find((d) => d.date === D1)!.activities.find(
      (a) => a.title === "清水寺"
    )!;
    await updateActivity(kiyomizu.id, { startTime: "08:00", endTime: "09:30" });

    // 拖排序：午饭拖到最前，当天的开始时间跟着整体顺延
    await moveActivity(added.id, { travelDate: D1, toIndex: 0 });
    const afterDrag = (await getItinerary(itId)).days.find((d) => d.date === D1)!.activities;
    expect(afterDrag.map((a) => a.title)).toEqual(["锦市场吃午饭", "清水寺"]);
    expect(afterDrag.map((a) => [a.startTime, a.endTime])).toEqual([
      ["08:00", "09:00"],
      ["12:00", "13:30"],
    ]);

    // 拖到次日
    await moveActivity(added.id, { travelDate: D2, toIndex: 0 });

    // 锁定一条
    await updateActivity(kiyomizu.id, { isLocked: true });

    // 删
    const d5 = (await getItinerary(itId)).days.find((d) => d.date === D5)!;
    const backHome = d5.activities.find((a) => a.title === "返程")!;
    await deleteActivity(backHome.id);

    // 刷新：全部从库里重读
    const fresh = await getItinerary(itId);

    const day1 = fresh.days.find((d) => d.date === D1)!;
    const day2 = fresh.days.find((d) => d.date === D2)!;
    const freshD5 = fresh.days.find((d) => d.date === D5)!;

    expect(day1.activities.map((a) => a.title)).toEqual(["清水寺"]);
    // 拖到次日落在最前，次日时间同样顺延
    expect(day2.activities.map((a) => a.title)).toEqual(["锦市场吃午饭", "伏见稻荷"]);
    const day2Starts = day2.activities.map((a) => a.startTime).filter(Boolean) as string[];
    expect([...day2Starts].sort()).toEqual(day2Starts);

    const lockedItem = day1.activities[0];
    expect(lockedItem.isLocked).toBe(true);
    // 拖动顺延后清水寺接的是午饭原来的锚点；锁定只保护内容不被 AI 改
    expect(lockedItem.startTime).toBe("12:00");
    expect(lockedItem.endTime).toBe("13:30");

    expect(freshD5.activities).toHaveLength(0);
    const totalActivities = fresh.days.reduce((n, d) => n + d.activities.length, 0);
    expect(totalActivities).toBe(5); // 5 条原始 - 1 删除 + 1 新增
    expect(t.id).toBeTruthy();
  }, 40000);

  it("拒绝把项目移动到旅行区间之外", async () => {
    const { itinerary } = await tripWithPlan();
    const first = itinerary.activities[0];
    await expect(
      moveActivity(first.id, { travelDate: "2026-06-01", toIndex: 0 })
    ).rejects.toThrow(/不在|日期/);
  }, 40000);
});

describe("验收场景五 · 修改已有计划", () => {
  it("差异分五类、锁定项被禁用、只勾部分应用后其余不变", async () => {
    const { t, itinerary, byName } = await tripWithPlan();

    const day1Item = itinerary.activities.find((a) => a.travelDate === D1)!;
    const day2Item = itinerary.activities.find((a) => a.travelDate === D2)!;
    const day3Item = itinerary.activities.find((a) => a.travelDate === D3)!;
    const day4Item = itinerary.activities.find((a) => a.travelDate === D4)!;

    // 锁定 D1 的项目，AI 后续若想改它必须被挡住
    await updateActivity(day1Item.id, { isLocked: true });

    // 新增一篇资料 → 新资源 → 标记想去
    const src2 = await createTextSource(t.id, {
      text: "岚山竹林清晨人少，适合安排半天。",
      title: "追加攻略",
    });
    await extractSource(src2.id, {
      client: new FakeClient([extractPayload([{ name: "岚山竹林" }])]),
    });
    const ext2 = await getExtraction(src2.id);
    await confirmExtraction(src2.id, ext2.payload.resources);
    const arashiyama = (await listResources(t.id)).find((r) => r.name === "岚山竹林")!;
    expect(arashiyama.userStatus).toBe("want");

    // 重新生成：改时间 + 改名 + 移动 + 新增 + 删除，五类齐活
    const days = [
      // 锁定项：AI 试图改时间和改名，应被标记为不可应用
      day(D1, [
        act({
          existing_activity_id: day1Item.id,
          title: "清水寺（改成这个名）",
          start_time: "14:00",
          end_time: "16:00",
        }),
      ]),
      // 未变：字段必须与原记录逐项一致，否则会被判为内容变更
      day(D2, [
        act({
          existing_activity_id: day2Item.id,
          title: day2Item.title,
          category: day2Item.category,
          start_time: day2Item.startTime!,
          end_time: day2Item.endTime!,
          duration_min: day2Item.duration,
          address: day2Item.address,
          notes: day2Item.notes,
          resource_id: day2Item.resourceId,
          reason: day2Item.reason,
          transport_suggestion: day2Item.transportSuggestion,
        }),
      ]),
      // 改时间
      day(D3, [
        act({
          existing_activity_id: day3Item.id,
          title: day3Item.title,
          start_time: "15:30",
          end_time: "17:00",
        }),
      ]),
      // 新增 + 仅内容变更（时间不动，只改推荐理由）
      day(D4, [
        act({ title: "岚山竹林", resource_id: arashiyama.id, start_time: "08:00" }),
        act({
          existing_activity_id: day4Item.id,
          title: day4Item.title,
          category: day4Item.category,
          start_time: day4Item.startTime!,
          end_time: day4Item.endTime!,
          duration_min: day4Item.duration,
          address: day4Item.address,
          notes: day4Item.notes,
          resource_id: day4Item.resourceId,
          reason: "改成一个更有说服力的理由",
          transport_suggestion: day4Item.transportSuggestion,
        }),
      ]),
      // D5 原有返程被删掉（不出现即视为移除）
    ];

    const gen2 = await generatePlan(t.id, {
      client: new FakeClient([planPayload(days, { name: "加入岚山" })]),
    });

    // 生成后正式行程未被改动
    const untouched = await getActiveItinerary(t.id);
    expect(untouched!.activities).toHaveLength(5);

    const preview = await getProposalDiff(gen2.taskId);
    const diff = preview.diff;

    // 五类都要出现
    expect(diff.summary.added).toBeGreaterThanOrEqual(1);
    expect(diff.summary.removed).toBeGreaterThanOrEqual(1);
    expect(diff.summary.time_changed).toBeGreaterThanOrEqual(1);
    expect(diff.summary.content_changed).toBeGreaterThanOrEqual(1);
    expect(diff.summary.unchanged).toBeGreaterThanOrEqual(1);

    // 锁定项被禁用
    const lockedEntry = diff.entries.find((e) => e.before?.id === day1Item.id);
    expect(lockedEntry?.locked).toBe(true);
    expect(lockedEntry?.blocked).toBe(true);
    expect(lockedEntry?.blockedReason).toBeTruthy();
    expect(diff.blockedCount).toBeGreaterThanOrEqual(1);

    // 只勾「新增」这一条；同时「恶意」勾上锁定项，验证锁定优先级高于用户勾选
    const addedIds = diff.entries.filter((e) => e.type === "added").map((e) => e.changeId);
    const partial = await applyProposal(gen2.taskId, {
      acceptedChangeIds: [...addedIds, lockedEntry!.changeId],
    });
    expect(partial.applied).toBe(addedIds.length);
    expect(partial.skippedLocked).toBe(1);

    const after = await getActiveItinerary(t.id);
    // 新增生效
    expect(after!.activities.some((a) => a.title === "岚山竹林")).toBe(true);
    // 锁定的没被改：同一条记录、同名称、同时间，连 id 都不变
    const d1After = after!.activities.find((a) => a.travelDate === D1)!;
    expect(d1After.id).toBe(day1Item.id);
    expect(d1After.title).toBe("清水寺");
    expect(d1After.startTime).toBe(day1Item.startTime);
    // 未勾选的时间修改没生效
    const d3After = after!.activities.find((a) => a.travelDate === D3)!;
    expect(d3After.startTime).toBe(day3Item.startTime);
    // 未勾选的删除没生效
    expect(after!.activities.some((a) => a.travelDate === D5)).toBe(true);
    // 只有 1 个 active
    expect(await prisma.itinerary.count({ where: { travelId: t.id, status: "active" } })).toBe(1);
  }, 40000);

  it("放弃 AI 更新后正式行程一字不改", async () => {
    const { t, itinerary } = await tripWithPlan();
    const before = itinerary.activities.map((a) => ({
      id: a.id,
      title: a.title,
      startTime: a.startTime,
    }));

    const src = await createTextSource(t.id, { text: "随便一段新资料，提到清水寺。" });
    await extractSource(src.id, {
      client: new FakeClient([extractPayload([{ name: "清水寺" }])]),
    });

    const gen = await generatePlan(t.id, {
      client: new FakeClient([
        planPayload([day(D1, [act({ title: "完全换一套安排", start_time: "20:00" })])]),
      ]),
    });
    await discardProposal(gen.taskId);

    const after = (await getActiveItinerary(t.id))!.activities.map((a) => ({
      id: a.id,
      title: a.title,
      startTime: a.startTime,
    }));
    expect(after).toEqual(before);
  }, 40000);
});

describe("验收场景六 · 版本恢复", () => {
  it("制造 4 个版本后恢复 v2，版本列表仍保留 v1–v4 并新增 v5", async () => {
    const { t, itinerary } = await tripWithPlan(); // v1 自动生成
    const itId = itinerary.id;

    // v2
    await updateActivity(itinerary.activities[0].id, { startTime: "07:00" });
    await createSnapshot(t.id, itId, "manual", "第二次调整");

    // v3
    await updateActivity(itinerary.activities[1].id, { startTime: "07:30" });
    await createSnapshot(t.id, itId, "manual", "第三次调整");

    // v4
    await createActivity(itId, {
      title: "临时增加的项目",
      category: "other",
      travelDate: D4,
    });
    await createSnapshot(t.id, itId, "manual", "第四次调整");

    const before = await listVersions(t.id);
    expect(before.length).toBeGreaterThanOrEqual(4);
    const v2 = before.find((v) => v.versionNumber === 2)!;
    const v2Detail = await getVersionDetail(v2.id);
    const v2ActivityCount = v2Detail.snapshot.activities.length;

    // 恢复 v2
    const restored = await restoreVersion(v2.id);

    const nowActive = await getActiveItinerary(t.id);
    expect(nowActive!.id).toBe(restored.itineraryId);
    expect(nowActive!.activities).toHaveLength(v2ActivityCount);

    // v2 里第一条是 07:00，第三/四次调整的效果不应残留
    const times = nowActive!.activities.map((a) => a.startTime);
    expect(times).toContain("07:00");
    expect(times).not.toContain("07:30");
    expect(nowActive!.activities.some((a) => a.title === "临时增加的项目")).toBe(false);

    // 旧版本一个都不能少，且新增了一个恢复版本
    const after = await listVersions(t.id);
    expect(after.length).toBe(before.length + 1);
    for (const v of before) {
      expect(after.some((x) => x.id === v.id)).toBe(true);
    }
    const newest = after.find((v) => v.versionNumber === before.length + 1)!;
    expect(newest).toBeTruthy();

    // 恢复后 active 行程唯一
    expect(await prisma.itinerary.count({ where: { travelId: t.id, status: "active" } })).toBe(1);
  }, 40000);
});

describe("回归红线 · 每次改动后必查", () => {
  it("红线1：改资源状态，行程项目数量不变", async () => {
    const { t, itinerary, resources } = await tripWithPlan();
    const before = itinerary.activities.length;

    await updateResource(resources[0].id, { userStatus: "skipped" });
    await updateResource(resources[0].id, { userStatus: "scheduled" });

    const after = await prisma.activity.count({ where: { itineraryId: itinerary.id } });
    expect(after).toBe(before);
    expect(t.id).toBeTruthy();
  }, 40000);

  it("红线2：放弃 AI 更新，activities 的 updatedAt 全部不变", async () => {
    const { t, itinerary } = await tripWithPlan();
    const before = await prisma.activity.findMany({
      where: { itineraryId: itinerary.id },
      select: { id: true, updatedAt: true },
      orderBy: { id: "asc" },
    });

    const gen = await generatePlan(t.id, {
      client: new FakeClient([planPayload([day(D1, [act({ title: "新安排" })])])]),
    });
    await getProposalDiff(gen.taskId);
    await discardProposal(gen.taskId);

    const after = await prisma.activity.findMany({
      where: { itineraryId: itinerary.id },
      select: { id: true, updatedAt: true },
      orderBy: { id: "asc" },
    });
    expect(after.map((a) => a.id)).toEqual(before.map((a) => a.id));
    for (let i = 0; i < after.length; i += 1) {
      expect(after[i].updatedAt.getTime()).toBe(before[i].updatedAt.getTime());
    }
  }, 40000);

  it("红线3：恢复版本后，所有历史版本快照仍可解析", async () => {
    const { t, itinerary } = await tripWithPlan();
    await createSnapshot(t.id, itinerary.id, "manual", "额外存档");
    const versions = await listVersions(t.id);
    const target = versions[versions.length - 1];

    await restoreVersion(target.id);

    const all = await prisma.planVersion.findMany({ where: { travelId: t.id } });
    expect(all.length).toBeGreaterThanOrEqual(versions.length);
    for (const v of all) {
      const parsed = JSON.parse(v.snapshotData);
      expect(Array.isArray(parsed.activities)).toBe(true);
      expect(parsed.itinerary).toBeTruthy();
      expect(parsed.travel).toBeTruthy();
    }
  }, 40000);

  it("红线4：任意操作后，同一旅行的 active 行程始终只有 1 个", async () => {
    const { t, itinerary } = await tripWithPlan();

    // 连续生成两次并都应用
    await updateActivity(itinerary.activities[0].id, { startTime: "06:00" });
    const gen = await generatePlan(t.id, {
      client: new FakeClient([
        planPayload([day(D1, [act({ title: "再来一次", start_time: "11:00" })])]),
      ]),
    });
    await applyProposal(gen.taskId);

    // 再恢复一个版本
    const versions = await listVersions(t.id);
    await restoreVersion(versions[0].id);

    const actives = await prisma.itinerary.count({ where: { travelId: t.id, status: "active" } });
    expect(actives).toBe(1);
  }, 40000);
});
