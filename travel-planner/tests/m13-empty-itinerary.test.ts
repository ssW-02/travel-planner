import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import { FakeClient, act, day, planPayload } from "./fake-ai";
import {
  applyProposal,
  generatePlan,
  getActiveItinerary,
  getProposalDiff,
} from "@/lib/services/plan";
import { getOverview, listTravels } from "@/lib/services/travel";
import { deleteActivity } from "@/lib/services/itinerary";
import { getHomeGroups } from "@/lib/services/group";

const D1 = "2026-04-01";
const D2 = "2026-04-02";
const D3 = "2026-04-03";

beforeEach(async () => {
  await resetDb();
});

function threeDays() {
  return [
    day(D1, [act({ title: "清水寺" })]),
    day(D2, [act({ title: "伏见稻荷" })]),
    day(D3, [act({ title: "岚山竹林" })]),
  ];
}

async function seedPlan() {
  const t = await seedTravel({ startDate: D1, endDate: D3 });
  await prisma.resource.create({
    data: { travelId: t.id, name: "清水寺", nameNormalized: "清水寺", category: "attraction" },
  });
  const { taskId } = await generatePlan(t.id, { client: new FakeClient([planPayload(threeDays())]) });
  await applyProposal(taskId);
  return t;
}

describe("问题六 · 项目删空后不再显示「有正式行程」", () => {
  it("有项目时各入口都认为已有正式行程", async () => {
    const t = await seedPlan();

    expect((await getOverview(t.id)).hasActiveItinerary).toBe(true);
    expect((await listTravels()).find((x) => x.id === t.id)?.hasActiveItinerary).toBe(true);
    expect((await getHomeGroups()).travels[0].hasActiveItinerary).toBe(true);
  });

  it("删光全部项目后，概览 / 首页 / 列表都改为「没有正式行程」", async () => {
    const t = await seedPlan();
    const acts = await prisma.activity.findMany({ where: { itinerary: { travelId: t.id } } });
    for (const a of acts) await deleteActivity(a.id);

    expect(await prisma.activity.count()).toBe(0);

    const overview = await getOverview(t.id);
    expect(overview.hasActiveItinerary).toBe(false);
    expect(overview.stats.completedDays).toBe(0);

    expect((await listTravels()).find((x) => x.id === t.id)?.hasActiveItinerary).toBe(false);
    expect((await getHomeGroups()).travels[0].hasActiveItinerary).toBe(false);
  });

  it("只删掉一部分项目时，仍然算有正式行程", async () => {
    const t = await seedPlan();
    const first = await prisma.activity.findFirst({ where: { travelDate: D1 } });
    await deleteActivity(first!.id);

    expect((await getOverview(t.id)).hasActiveItinerary).toBe(true);
  });

  it("删空后重新生成：AI 页按「首次生成」处理", async () => {
    const t = await seedPlan();
    const acts = await prisma.activity.findMany({ where: { itinerary: { travelId: t.id } } });
    for (const a of acts) await deleteActivity(a.id);

    const res = await generatePlan(t.id, { client: new FakeClient([planPayload(threeDays())]) });
    expect(res.hasActiveItinerary).toBe(false);

    const preview = await getProposalDiff(res.taskId);
    expect(preview.hasActiveItinerary).toBe(false);
    expect(preview.diff.summary.added).toBe(3);
  });

  it("删空后采用新方案会复用同一条行程，不会多出第二条 active", async () => {
    const t = await seedPlan();
    const before = await getActiveItinerary(t.id);
    const acts = await prisma.activity.findMany({ where: { itinerary: { travelId: t.id } } });
    for (const a of acts) await deleteActivity(a.id);

    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload(threeDays())]),
    });
    const result = await applyProposal(taskId);

    expect(result.created).toBe(true);
    expect(result.itineraryId).toBe(before!.id);

    const all = await prisma.itinerary.findMany({ where: { travelId: t.id } });
    expect(all).toHaveLength(1);
    expect(all.filter((i) => i.status === "active")).toHaveLength(1);
    expect(await prisma.activity.count()).toBe(3);
    expect((await getOverview(t.id)).hasActiveItinerary).toBe(true);
  });
});
