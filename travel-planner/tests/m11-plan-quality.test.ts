import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import { FakeClient, act, day, planPayload } from "./fake-ai";
import { describeJsonFailure, parseJsonLoose, repairJson } from "@/lib/ai/json";
import {
  applyProposal,
  fillMissingDays,
  generatePlan,
  planTokenBudget,
} from "@/lib/services/plan";
import type { PlanProposal } from "@/lib/ai/schemas";

const D1 = "2026-04-01";
const D2 = "2026-04-02";
const D3 = "2026-04-03";

beforeEach(async () => {
  await resetDb();
});

async function addWant(travelId: string, name: string, category = "attraction") {
  return prisma.resource.create({
    data: { travelId, name, nameNormalized: name, category, userStatus: "want" },
  });
}

describe("问题四 · JSON 宽松解析", () => {
  it("纯 JSON 直接通过", () => {
    expect(parseJsonLoose('{"a":1}')).toEqual({ a: 1 });
  });

  it("代码块包裹能取出内容", () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("前后带解释文字也能取出", () => {
    expect(parseJsonLoose('好的，结果如下：\n{"a":1}\n希望有帮助。')).toEqual({ a: 1 });
  });

  it("尾随逗号会被修掉", () => {
    expect(parseJsonLoose('{"a":1,"b":[1,2,],}')).toEqual({ a: 1, b: [1, 2] });
  });

  it("被截断在数组元素中间时，保留已完成的元素", () => {
    const text = '{"days":[{"d":"1"},{"d":"2"},{"d":';
    expect(parseJsonLoose(text)).toEqual({ days: [{ d: "1" }, { d: "2" }] });
  });

  it("被截断在字符串中间时，回退到上一个完整结构", () => {
    const text = '{"days":[{"title":"清水寺"},{"title":"伏见';
    expect(parseJsonLoose(text)).toEqual({ days: [{ title: "清水寺" }] });
  });

  it("缺少收尾括号时自动补齐", () => {
    const text = '{"proposals":[{"name":"方案A","days":[{"date":"2026-04-01","activities":[]';
    const parsed = parseJsonLoose(text) as { proposals: Array<{ name: string }> };
    expect(parsed.proposals[0].name).toBe("方案A");
  });

  it("悬空的 key 会被丢弃", () => {
    expect(parseJsonLoose('{"a":1,"b":')).toEqual({ a: 1 });
  });

  it("完全不是 JSON 时报错，并说明不是 JSON", () => {
    expect(() => parseJsonLoose("今天天气不错，建议去岚山。")).toThrow(/不是有效 JSON/);
    expect(describeJsonFailure("今天天气不错")).toMatch(/不是有效 JSON/);
  });

  it("截断的输入会被识别为「被截断」而不是「格式错误」", () => {
    expect(describeJsonFailure('{"days":[{"a":1}')).toMatch(/截断/);
  });

  it("repairJson 对完整 JSON 保持原样", () => {
    const ok = '{"a":1,"b":[1,2]}';
    expect(JSON.parse(repairJson(ok))).toEqual(JSON.parse(ok));
  });
});

describe("问题四 · 每日覆盖补齐", () => {
  const resources = [
    { id: "r1", name: "清水寺", category: "attraction" },
    { id: "r2", name: "菊乃井", category: "food" },
    { id: "r3", name: "岚山竹林", category: "attraction" },
  ];

  function proposalWith(days: PlanProposal["days"]): PlanProposal {
    return {
      name: "方案A",
      description: null,
      days,
      pending_questions: [],
      not_scheduled: [],
    };
  }

  it("空缺的日期会用剩余资源补上，并给出告警", () => {
    const p = proposalWith([
      { date: D1, theme: null, activities: [act({ title: "清水寺", resource_id: "r1" }) as never] },
    ]);
    const res = fillMissingDays(p, [D1, D2, D3], resources, { maxPerDay: 2 });

    expect(res.proposal.days.map((d) => d.date)).toEqual([D1, D2, D3]);
    expect(res.proposal.days[1].activities.length).toBeGreaterThan(0);
    expect(res.filledDates).toEqual([D2, D3]);
    expect(res.warnings.join()).toMatch(/未安排/);

    // 已经用过的 r1 不应再被安排
    const used = res.proposal.days.flatMap((d) => d.activities.map((a) => a.resource_id));
    expect(used.filter((id) => id === "r1")).toHaveLength(1);
  });

  it("补齐项带合法时间与类型", () => {
    const res = fillMissingDays(proposalWith([]), [D1], resources, { maxPerDay: 1 });
    const a = res.proposal.days[0].activities[0];
    expect(a.start_time).toMatch(/^\d{2}:\d{2}$/);
    expect(a.end_time).toMatch(/^\d{2}:\d{2}$/);
    expect(a.duration_min).toBeGreaterThan(0);
    expect(["attraction", "food", "rest"]).toContain(a.category);
  });

  it("资源不够时补「自由活动」占位，而不是留空", () => {
    const res = fillMissingDays(proposalWith([]), [D1], [], { maxPerDay: 2 });
    const acts = res.proposal.days[0].activities;
    expect(acts).toHaveLength(1);
    expect(acts[0].title).toMatch(/自由活动/);
    expect(acts[0].category).toBe("rest");
    expect(res.warnings[0]).toMatch(/自由活动/);
  });

  it("已有安排的天完全不动", () => {
    const existing = {
      date: D1,
      theme: "古都",
      activities: [act({ title: "清水寺", resource_id: "r1" }) as never],
    };
    const res = fillMissingDays(
      proposalWith([existing]),
      [D1],
      resources
    );
    expect(res.proposal.days[0].theme).toBe("古都");
    expect(res.proposal.days[0].activities).toHaveLength(1);
    expect(res.filledDates).toEqual([]);
  });

  it("补齐后的日期按旅行顺序排列", () => {
    const p = proposalWith([
      { date: D3, theme: null, activities: [act({ title: "大阪城" }) as never] },
    ]);
    const res = fillMissingDays(p, [D1, D2, D3], resources);
    expect(res.proposal.days.map((d) => d.date)).toEqual([D1, D2, D3]);
  });
});

describe("问题四 · 生成行程的完整性", () => {
  it("AI 只给一天，结果也会覆盖全部三天", async () => {
    const t = await seedTravel({ startDate: D1, endDate: D3 });
    await addWant(t.id, "清水寺");
    await addWant(t.id, "菊乃井", "food");
    await addWant(t.id, "岚山竹林");

    const res = await generatePlan(t.id, {
      client: new FakeClient([planPayload([day(D1, [act({ title: "清水寺" })])])]),
    });

    expect(res.proposals[0].days).toHaveLength(3);
    for (const d of res.proposals[0].days) {
      expect(d.activities.length).toBeGreaterThan(0);
    }
    expect(res.warnings.join()).toMatch(/未安排/);
    expect(res.dates).toEqual([D1, D2, D3]);
  });

  it("被截断的 JSON 仍然能生成方案，且不触发重试", async () => {
    const t = await seedTravel({ startDate: D1, endDate: D3 });
    await addWant(t.id, "清水寺");
    await addWant(t.id, "岚山竹林");

    const payload = planPayload([
      day(D1, [act({ title: "清水寺" })]),
      day(D2, [act({ title: "岚山竹林" })]),
      day(D3, [act({ title: "金阁寺" })]),
    ]);
    const truncated = payload.slice(0, payload.indexOf('"date":"2026-04-03"') + 12);

    const client = new FakeClient([truncated]);
    const res = await generatePlan(t.id, { client });

    expect(client.calls).toHaveLength(1); // 没有走第二次请求
    expect(res.taskId).toBeTruthy();
    expect(res.proposals[0].days).toHaveLength(3);
  });

  it("采用方案后每一天都有项目", async () => {
    const t = await seedTravel({ startDate: D1, endDate: D3 });
    await addWant(t.id, "清水寺");
    await addWant(t.id, "岚山竹林");

    const { taskId } = await generatePlan(t.id, {
      client: new FakeClient([planPayload([day(D1, [act({ title: "清水寺" })])])]),
    });
    await applyProposal(taskId);

    const acts = await prisma.activity.findMany({ orderBy: { travelDate: "asc" } });
    const dates = [...new Set(acts.map((a) => a.travelDate))];
    expect(dates).toEqual([D1, D2, D3]);
  });

  it("输出预算随天数增长，但有上限", () => {
    expect(planTokenBudget(1)).toBe(2400);
    expect(planTokenBudget(5)).toBe(6000);
    expect(planTokenBudget(30)).toBe(8000);
  });

  it("请求带上输出预算，prompt 要求单方案并列出全部日期", async () => {
    const t = await seedTravel({ startDate: D1, endDate: D3 });
    await addWant(t.id, "清水寺");

    const client = new FakeClient([planPayload([day(D1, [act({ title: "清水寺" })])])]);
    await generatePlan(t.id, { client });

    const req = client.calls[0];
    expect(req.maxTokens).toBe(planTokenBudget(3));
    expect(req.user).toContain("必须覆盖");
    for (const d of [D1, D2, D3]) expect(req.user).toContain(d);
    expect(req.system).toContain("只生成 1 套方案");
  });
});
