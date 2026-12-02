import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import { FakeClient, act, day, planPayload } from "./fake-ai";
import {
  generatePlan,
  getProposalDiff,
  applyProposal,
  discardProposal,
  getActiveItinerary,
} from "@/lib/services/plan";
import { listVersions } from "@/lib/services/version";

const D1 = "2026-04-01";
const D2 = "2026-04-02";
const D3 = "2026-04-03";
const D4 = "2026-04-04";
const D5 = "2026-04-05";

function fiveDays() {
  return [
    day(D1, [act({ title: "清水寺" })]),
    day(D2, [act({ title: "伏见稻荷" })]),
    day(D3, [act({ title: "岚山竹林" })]),
    day(D4, [act({ title: "金阁寺" })]),
    day(D5, [act({ title: "大阪城" })]),
  ];
}

async function addWantResource(travelId: string, name: string) {
  return prisma.resource.create({
    data: {
      travelId,
      name,
      nameNormalized: name,
      category: "attraction",
      userStatus: "want",
    },
  });
}

async function seedApplied() {
  const t = await seedTravel();
  await addWantResource(t.id, "清水寺");
  const first = await generatePlan(t.id, { client: new FakeClient([planPayload(fiveDays())]) });
  await applyProposal(first.taskId);
  const it = (await getActiveItinerary(t.id))!;
  const byTitle = new Map(it.activities.map((a) => [a.title, a]));
  return { t, it, byTitle };
}

beforeEach(async () => {
  await resetDb();
});

describe("M5 · 生成方案（只进暂存区）", () => {
  it("生成成功但不创建任何正式行程", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(fiveDays())]) });

    expect(res.proposals).toHaveLength(1);
    expect(res.proposals[0].days).toHaveLength(5);
    expect(res.hasActiveItinerary).toBe(false);

    expect(await prisma.itinerary.count()).toBe(0);
    expect(await prisma.activity.count()).toBe(0);

    const task = await prisma.aiTask.findFirst({ where: { travelId: t.id } });
    expect(task?.status).toBe("success");
    expect(task?.taskType).toBe("plan");
    expect(JSON.parse(task!.resultData!).proposals).toHaveLength(1);
  });

  it("没有想去资源且没有正式行程时给出明确提示", async () => {
    const t = await seedTravel();
    await expect(
      generatePlan(t.id, { client: new FakeClient([planPayload(fiveDays())]) })
    ).rejects.toThrow(/想去/);
  });

  it("prompt 中包含想去资源、锁定项目与日期", async () => {
    const t = await seedTravel();
    const r = await addWantResource(t.id, "清水寺");
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "旧行程", status: "active" },
    });
    await prisma.activity.create({
      data: {
        itineraryId: it.id,
        title: "已订的怀石料理",
        category: "food",
        travelDate: D2,
        startTime: "18:00",
        isLocked: true,
      },
    });

    const client = new FakeClient([planPayload(fiveDays())]);
    await generatePlan(t.id, { client });
    const user = client.calls[0].user;

    expect(user).toContain(`id=${r.id}`);
    expect(user).toContain("已锁定");
    expect(user).toContain("已订的怀石料理");
    expect(user).toContain("2026-04-01 至 2026-04-05");
  });

  it("支持 1-2 套方案", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const res = await generatePlan(t.id, {
      client: new FakeClient([planPayload(fiveDays(), { extraProposal: true })]),
    });
    expect(res.proposals).toHaveLength(2);
    expect(res.proposals[1].name).toBe("方案B");
  });
});

describe("M5 · 方案内容服务端校正", () => {
  it("旅行区间外的日期被丢弃并告警", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const days = [...fiveDays(), day("2026-04-20", [act({ title: "越界行程" })])];

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });

    expect(res.proposals[0].days).toHaveLength(5);
    expect(res.warnings.join()).toMatch(/区间外/);
  });

  it("不属于本旅行的 resource_id 被置空", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const days = fiveDays();
    days[0].activities[0].resource_id = "cl_ghost_resource";

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });
    expect(res.proposals[0].days[0].activities[0].resource_id).toBeNull();
  });

  it("锁定项目被 AI 修改时保留冲突以便展示，应用阶段才阻止", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const it = await prisma.itinerary.create({
      data: { travelId: t.id, name: "旧行程", status: "active" },
    });
    const locked = await prisma.activity.create({
      data: {
        itineraryId: it.id,
        title: "已订的怀石料理",
        category: "food",
        travelDate: D2,
        startTime: "18:00",
        endTime: "20:00",
        isLocked: true,
      },
    });

    const days = fiveDays();
    days[1].activities.push(
      act({
        title: "被改名的餐厅",
        category: "food",
        existing_activity_id: locked.id,
        start_time: "12:00",
        end_time: "13:00",
      })
    );

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });
    const returned = res.proposals[0].days[1].activities.find(
      (a) => a.existing_activity_id === locked.id
    );

    // 冲突要能看到：保留 AI 的原始提议
    expect(returned?.title).toBe("被改名的餐厅");
    expect(returned?.start_time).toBe("12:00");
    expect(res.warnings.join()).toMatch(/锁定/);

    // 差异页把它标为阻塞，应用时不会落库
    const preview = await getProposalDiff(res.taskId);
    const entry = preview.diff.entries.find((e) => e.before?.id === locked.id)!;
    expect(entry.blocked).toBe(true);
    expect(preview.defaultAccepted).not.toContain(entry.changeId);

    const row = await prisma.activity.findUnique({ where: { id: locked.id } });
    expect(row?.title).toBe("已订的怀石料理");
  });

  it("同一天重复项目只保留一条", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const days = fiveDays();
    days[0].activities.push(act({ title: "清水寺 ", start_time: "14:00", end_time: "15:00" }));

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });
    expect(res.proposals[0].days[0].activities).toHaveLength(1);
    expect(res.warnings.join()).toMatch(/重复/);
  });

  it("未安排的天数会写进告警", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const days = [day(D1, [act({ title: "清水寺" })])];

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });
    expect(res.warnings.join()).toMatch(/未安排/);
  });

  it("分类同义词归一化，不因一个词重试", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const days = fiveDays();
    days[0].activities.push(act({ title: "菊乃井", category: "restaurant" }));

    const client = new FakeClient([planPayload(days)]);
    const res = await generatePlan(t.id, { client });

    expect(client.calls).toHaveLength(1);
    const items = res.proposals[0].days[0].activities;
    expect(items.find((a) => a.title === "菊乃井")?.category).toBe("food");
  });
});

describe("M5 · 首次应用方案", () => {
  it("创建正式行程、写入项目、生成首个版本快照", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(fiveDays())]),
    });

    const result = await applyProposal(taskId);

    expect(result.created).toBe(true);
    const it = await getActiveItinerary(t.id);
    expect(it).not.toBeNull();
    expect(it?.name).toBe("方案A");
    expect(it?.activities).toHaveLength(5);

    const versions = await listVersions(t.id);
    expect(versions).toHaveLength(1);
    expect(versions[0].changeType).toBe("initial");
    expect(versions[0].versionNumber).toBe(1);

    const task = await prisma.aiTask.findUnique({ where: { id: taskId } });
    expect(task?.status).toBe("applied");
  });

  it("被安排进行程的资源自动变为「已安排」", async () => {
    const t = await seedTravel();
    const r = await addWantResource(t.id, "清水寺");
    const days = fiveDays();
    days[0].activities[0].resource_id = r.id;

    const { taskId } = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });
    await applyProposal(taskId);

    const after = await prisma.resource.findUnique({ where: { id: r.id } });
    expect(after?.userStatus).toBe("scheduled");
  });

  it("同一天多个项目按顺序分配 sortOrder", async () => {
    const t = await seedTravel();
    await addWantResource(t.id, "清水寺");
    const days = fiveDays();
    days[0].activities.push(
      act({ title: "二年坂", start_time: "11:00", end_time: "12:00" }),
      act({ title: "八坂神社", start_time: "13:00", end_time: "14:00" })
    );
    const { taskId } = await generatePlan(t.id, { client: new FakeClient([planPayload(days)]) });
    await applyProposal(taskId);

    const acts = await prisma.activity.findMany({
      where: { travelDate: D1 },
      orderBy: { sortOrder: "asc" },
    });
    expect(acts.map((a) => a.sortOrder)).toEqual([0, 100, 200]);
  });
});

describe("M5 · 差异预览与部分应用", () => {

  it("差异预览返回五类变化与默认勾选", async () => {
    const { t, byTitle } = await seedApplied();
    const qingshui = byTitle.get("清水寺")!;
    const fushimi = byTitle.get("伏见稻荷")!;

    const days = [
      day(D1, [
        act({
          title: "清水寺",
          existing_activity_id: qingshui.id,
          start_time: "08:00",
          end_time: "09:30",
        }),
      ]),
      day(D2, []),
      day(D3, [act({ title: "岚山竹林", existing_activity_id: byTitle.get("岚山竹林")!.id })]),
      day(D4, [act({ title: "金阁寺", existing_activity_id: byTitle.get("金阁寺")!.id })]),
      day(D5, [act({ title: "大阪城", existing_activity_id: byTitle.get("大阪城")!.id })]),
    ];

    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(days)]),
    });
    const preview = await getProposalDiff(taskId);

    expect(preview.diff.summary.time_changed).toBe(1);
    expect(preview.diff.summary.removed).toBe(1);
    expect(preview.diff.entries.find((e) => e.before?.id === fushimi.id)?.type).toBe("removed");
    expect(preview.defaultAccepted).not.toContain(`act:${fushimi.id}`);
    expect(preview.defaultAccepted).toContain(`act:${qingshui.id}`);
    expect(preview.hasActiveItinerary).toBe(true);
  });

  it("只应用勾选项，未勾选的保持原样", async () => {
    const { t, byTitle } = await seedApplied();
    const qingshui = byTitle.get("清水寺")!;

    const days = [
      day(D1, [
        act({
          title: "清水寺",
          existing_activity_id: qingshui.id,
          start_time: "08:00",
          end_time: "09:30",
        }),
      ]),
      day(D2, [act({ title: "伏见稻荷", existing_activity_id: byTitle.get("伏见稻荷")!.id })]),
      day(D3, [act({ title: "岚山竹林", existing_activity_id: byTitle.get("岚山竹林")!.id })]),
      day(D4, [act({ title: "金阁寺", existing_activity_id: byTitle.get("金阁寺")!.id })]),
      day(D5, [
        act({ title: "大阪城", existing_activity_id: byTitle.get("大阪城")!.id }),
        act({
          title: "道顿堀夜景",
          start_time: "19:00",
          end_time: "21:00",
          category: "other",
        }),
      ]),
    ];

    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(days)]),
    });
    const preview = await getProposalDiff(taskId);
    const addedId = preview.diff.entries.find((e) => e.type === "added")!.changeId;

    const result = await applyProposal(taskId, { acceptedChangeIds: [addedId] });

    expect(result.applied).toBe(1);
    const after = await prisma.activity.findMany({ where: { travelDate: D1 } });
    expect(after[0].startTime).toBe("09:00"); // 未勾选，时间不变

    const total = await prisma.activity.count();
    expect(total).toBe(6);
    expect(await prisma.activity.findFirst({ where: { title: "道顿堀夜景" } })).not.toBeNull();
  });

  it("锁定项目即使在勾选列表里也不会被修改", async () => {
    const { t, byTitle } = await seedApplied();
    const qingshui = byTitle.get("清水寺")!;
    await prisma.activity.update({
      where: { id: qingshui.id },
      data: { isLocked: true },
    });

    const days = fiveDays();
    days[0].activities[0] = act({
      title: "清水寺（改名了）",
      existing_activity_id: qingshui.id,
      start_time: "15:00",
      end_time: "16:00",
    });

    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(days)]),
    });
    const preview = await getProposalDiff(taskId);
    const blocked = preview.diff.entries.find((e) => e.before?.id === qingshui.id)!;
    expect(blocked.blocked).toBe(true);

    const result = await applyProposal(taskId, {
      acceptedChangeIds: [blocked.changeId],
    });

    expect(result.applied).toBe(0);
    expect(result.skippedLocked).toBe(1);

    const after = await prisma.activity.findUnique({ where: { id: qingshui.id } });
    expect(after?.title).toBe("清水寺");
    expect(after?.startTime).toBe("09:00");
  });

  it("应用前先自动存档，避免历史断层", async () => {
    const { t, byTitle } = await seedApplied();
    const qingshui = byTitle.get("清水寺")!;

    // 模拟用户在两次 AI 更新之间手动改了项目
    await prisma.activity.update({
      where: { id: qingshui.id },
      data: { notes: "手动补充：带现金" },
    });

    const days = fiveDays();
    days[0].activities[0] = act({
      title: "清水寺",
      existing_activity_id: qingshui.id,
      start_time: "08:00",
      end_time: "09:30",
    });
    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(days)]),
    });
    await applyProposal(taskId);

    const versions = await listVersions(t.id);
    expect(versions.length).toBe(3);
    const types = versions.map((v) => v.changeType);
    expect(types).toContain("initial");
    expect(types).toContain("manual");
    expect(types).toContain("apply_diff");

    const manual = versions.find((v) => v.changeType === "manual")!;
    expect(manual.changeDescription).toMatch(/自动存档/);
  });
});

describe("M5 · 放弃更新", () => {
  it("放弃后正式行程完全不变", async () => {
    const { t, byTitle } = await seedApplied();
    const before = await prisma.activity.findMany({ orderBy: { id: "asc" } });
    const beforeVersionCount = await prisma.planVersion.count();

    const days = fiveDays();
    days[0].activities[0] = act({
      title: "完全不同的安排",
      start_time: "20:00",
      end_time: "22:00",
    });
    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(days)]),
    });
    await discardProposal(taskId);

    const after = await prisma.activity.findMany({ orderBy: { id: "asc" } });
    expect(after.map((a) => a.title)).toEqual(before.map((a) => a.title));
    expect(after.map((a) => a.updatedAt.getTime())).toEqual(
      before.map((a) => a.updatedAt.getTime())
    );
    expect(await prisma.planVersion.count()).toBe(beforeVersionCount);

    const task = await prisma.aiTask.findUnique({ where: { id: taskId } });
    expect(task?.status).toBe("discarded");
    void byTitle;
  });
});
