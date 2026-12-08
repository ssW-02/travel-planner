import { beforeEach, describe, expect, it } from "vitest";

import * as travelsRoute from "@/app/api/travels/route";
import * as travelRoute from "@/app/api/travels/[id]/route";
import * as overviewRoute from "@/app/api/travels/[id]/overview/route";
import * as sourcesRoute from "@/app/api/travels/[id]/sources/route";
import * as resourcesRoute from "@/app/api/travels/[id]/resources/route";
import * as versionsRoute from "@/app/api/travels/[id]/versions/route";
import * as planRoute from "@/app/api/travels/[id]/plan/route";
import * as applyRoute from "@/app/api/tasks/[id]/apply/route";
import * as compareRoute from "@/app/api/versions/compare/route";

import { cookieFor, createTestUser, resetDb } from "./helpers";
import { prisma } from "@/lib/db";

/**
 * API 入参与 DB 播种不同：`preferences` 走 HTTP 时是字符串数组，
 * 落库才序列化成 JSON 字符串。混用会得到 400，这里单独定义。
 */
const apiTravel = {
  name: "日本关西 5 日游",
  destination: "日本·大阪/京都",
  startDate: "2026-04-01",
  endDate: "2026-04-05",
  travelerCount: 2,
  budget: 12000,
  budgetType: "total",
  preferences: ["景点为主", "自然风光"],
  travelPace: "normal",
  specialRequirements: "不吃生食",
};

/**
 * M8 · API 契约测试
 *
 * 这里测的不是业务逻辑（服务层已覆盖），而是 HTTP 边界：
 * 状态码、`{ ok, data }` / `{ ok:false, error }` 信封、中文错误文案、坏输入不返回 500。
 * 前端完全依赖这套信封，一旦漂移，页面会静默空白而不是报错。
 */

function ctx(id: string) {
  return { params: Promise.resolve({ id }) };
}

/** 所有接口都要求登录：请求统一带上当前测试账号的会话 Cookie */
let sessionCookie = "";

function jsonReq(url: string, method: string, body?: unknown) {
  return new Request(`http://127.0.0.1${url}`, {
    method,
    headers: { "content-type": "application/json", cookie: sessionCookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function plainReq(url: string, method = "GET") {
  return new Request(`http://127.0.0.1${url}`, { method, headers: { cookie: sessionCookie } });
}

async function read(res: Response) {
  return { status: res.status, body: (await res.json()) as any };
}

async function createTravel() {
  const res = await travelsRoute.POST(jsonReq("/api/travels", "POST", apiTravel));
  const { body } = await read(res);
  return body.data as { id: string; name: string };
}

beforeEach(async () => {
  await resetDb();
  const { user } = await createTestUser();
  sessionCookie = await cookieFor(user.id);
});

describe("M8 · API 信封与状态码", () => {
  it("列表为空时返回 ok:true 与空数组，而不是 null", async () => {
    const { status, body } = await read(await travelsRoute.GET(plainReq("/api/travels")));
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(0);
  });

  it("创建成功后返回完整实体，字段名保持 camelCase", async () => {
    const { status, body } = await read(
      await travelsRoute.POST(jsonReq("/api/travels", "POST", apiTravel))
    );
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.id).toBeTruthy();
    expect(body.data.startDate).toBe(apiTravel.startDate);
    expect(body.data.travelerCount).toBe(2);
    // 序列化契约：preferences 出参必须是数组，不能把 JSON 字符串直接透给前端
    expect(body.data.preferences).toEqual(["景点为主", "自然风光"]);
    // 派生字段由服务端算好，前端不自算天数
    expect(body.data.days).toBe(5);
  });

  it("必填缺失返回 400 + INVALID_INPUT + 中文文案", async () => {
    const { status, body } = await read(
      await travelsRoute.POST(jsonReq("/api/travels", "POST", { ...apiTravel, name: "  " }))
    );
    expect(status).toBe(400);
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("INVALID_INPUT");
    expect(body.error.message).toContain("旅行名称");
    // 用户可见文案不允许出现英文兜底
    expect(body.error.message).not.toMatch(/required/i);
  });

  it("请求体不是合法 JSON 时返回 400，不是 500", async () => {
    const bad = new Request("http://127.0.0.1/api/travels", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: sessionCookie },
      body: "{ 这不是 json",
    });
    const { status, body } = await read(await travelsRoute.POST(bad));
    expect(status).toBe(400);
    expect(body.error.code).toBe("INVALID_INPUT");
  });

  it("不存在的旅行返回 404 + NOT_FOUND", async () => {
    const { status, body } = await read(await travelRoute.GET(plainReq("/x"), ctx("no-such-id")));
    expect(status).toBe(404);
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.message).toContain("不存在");
  });

  it("删除后再次读取返回 404，且级联清掉关联数据", async () => {
    const t = await createTravel();
    await sourcesRoute.POST(jsonReq("/x", "POST", { type: "text", text: "清水寺很好" }), ctx(t.id));

    const del = await read(await travelRoute.DELETE(plainReq("/x", "DELETE"), ctx(t.id)));
    expect(del.status).toBe(200);

    const after = await read(await travelRoute.GET(plainReq("/x"), ctx(t.id)));
    expect(after.status).toBe(404);

    const sources = await read(await sourcesRoute.GET(plainReq("/x"), ctx(t.id)));
    expect(sources.status).toBe(404);
  });
});

describe("M8 · 跨资源接口一致性", () => {
  it("概览同时返回规划进度与完整度两个独立维度", async () => {
    const t = await createTravel();
    const { status, body } = await read(await overviewRoute.GET(plainReq("/x"), ctx(t.id)));
    expect(status).toBe(200);

    // 规划进度：三阶段，刚建好旅行应为 0%
    expect(body.data.planning.percent).toBe(0);
    expect(body.data.planning.stages.map((s: any) => s.key)).toEqual([
      "sources",
      "resources",
      "itinerary",
    ]);

    // 完整度：5 天全部空白
    expect(body.data.completeness.totalDays).toBe(5);
    expect(body.data.completeness.emptyDays).toHaveLength(5);
    expect(body.data.completeness.overall).toBe(0);

    expect(body.data.stats.totalDays).toBe(5);
    expect(body.data.hasActiveItinerary).toBe(false);
  });

  it("文本资料导入后出现在资料列表，状态为 pending", async () => {
    const t = await createTravel();
    const created = await read(
      await sourcesRoute.POST(
        jsonReq("/x", "POST", { type: "text", text: "第一天去清水寺，晚上住京都", title: "笔记" }),
        ctx(t.id)
      )
    );
    expect(created.status).toBe(200);
    expect(created.body.data.status).toBe("pending");

    const list = await read(await sourcesRoute.GET(plainReq("/x"), ctx(t.id)));
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].title).toBe("笔记");
  });

  it("不支持的导入类型返回 400 而不是 500", async () => {
    const t = await createTravel();
    const { status, body } = await read(
      await sourcesRoute.POST(jsonReq("/x", "POST", { type: "video" }), ctx(t.id))
    );
    expect(status).toBe(400);
    expect(body.error.message).toContain("不支持");
  });

  it("资源列表在没有任何资料时返回空数组而非报错", async () => {
    const t = await createTravel();
    const { status, body } = await read(
      await resourcesRoute.GET(plainReq("/x"), ctx(t.id))
    );
    expect(status).toBe(200);
    expect(body.data).toEqual([]);
  });

  it("版本列表为空时返回空数组", async () => {
    const t = await createTravel();
    const { status, body } = await read(await versionsRoute.GET(plainReq("/x"), ctx(t.id)));
    expect(status).toBe(200);
    expect(body.data).toEqual([]);
  });

  it("创建版本时缺少行程 id 返回 400", async () => {
    const t = await createTravel();
    const { status, body } = await read(
      await versionsRoute.POST(jsonReq("/x", "POST", {}), ctx(t.id))
    );
    expect(status).toBe(400);
    expect(body.error.message).toContain("行程");
  });

  it("版本对比缺参数返回 400，而不是抛未捕获异常", async () => {
    const res = await compareRoute.GET(plainReq("/api/versions/compare?a=only-one"));
    const { status, body } = await read(res);
    expect(status).toBe(400);
    expect(body.error.code).toBe("INVALID_INPUT");
  });

  it("对不存在的任务应用方案返回 404", async () => {
    const { status, body } = await read(
      await applyRoute.POST(jsonReq("/x", "POST", { acceptedChangeIds: [] }), ctx("ghost"))
    );
    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });
});

describe("M8 · AI 不可用时的降级", () => {
  it("没有「想去」资源时拒绝规划，给出可操作的提示", async () => {
    const t = await createTravel();
    const { status, body } = await read(
      await planRoute.POST(jsonReq("/x", "POST", {}), ctx(t.id))
    );
    expect(status).toBe(400);
    expect(body.error.message).toContain("资源");
  });

  it("AI 端点不可达时规划接口返回 502 AI_FAILED，而不是 500", async () => {
    const t = await createTravel();
    await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
        userStatus: "want",
      },
    });

    const { status, body } = await read(
      await planRoute.POST(jsonReq("/x", "POST", {}), ctx(t.id))
    );
    expect(status).toBe(502);
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("AI_FAILED");
    expect(body.error.message.length).toBeGreaterThan(0);
  }, 40000);
});
