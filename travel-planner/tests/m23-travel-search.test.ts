import { beforeEach, describe, expect, it } from "vitest";
import * as searchRoute from "@/app/api/travels/search/route";
import { matchTravels, queryTokens } from "@/lib/travel-search";
import { parseTravelQuery, searchTravels } from "@/lib/services/travel-search";
import { cookieFor, createTestUser, resetDb, seedTravel } from "./helpers";

/**
 * 问题一 · 落地页搜索
 *
 * 匹配规则是纯函数，这里逐条钉住；接口只测「信封 + 参数校验」，
 * 避免搜索逻辑和 HTTP 边界混在一起。
 */

const KYOTO = {
  name: "京都五日",
  destination: "日本·京都",
  startDate: "2026-04-01",
  endDate: "2026-04-05",
  travelerCount: 2,
};

const BEIJING = {
  name: "北京周末",
  destination: "北京",
  startDate: "2026-05-01",
  endDate: "2026-05-03",
  travelerCount: 4,
};

const BANGKOK = {
  name: "曼谷慢游",
  destination: "泰国·曼谷",
  startDate: "2026-04-03",
  endDate: "2026-04-08",
  travelerCount: 2,
};

/** 接口层的搜索只返回当前账号的旅行；服务层纯函数不带上下文，规则测试照旧 */
let sessionCookie = "";
let owner: { id: string };

beforeEach(async () => {
  await resetDb();
  const { user } = await createTestUser();
  owner = user;
  sessionCookie = await cookieFor(user.id);
});

function get(url: string) {
  return new Request(url, { headers: { cookie: sessionCookie } });
}

describe("搜索 · 匹配规则", () => {
  it("没有条件时返回全部旅行，顺序不变", () => {
    const all = matchTravels([KYOTO, BEIJING, BANGKOK], {});
    expect(all.map((t) => t.name)).toEqual(["京都五日", "北京周末", "曼谷慢游"]);
  });

  it("地点按子串匹配，且能拆成多个词同时命中", () => {
    expect(matchTravels([KYOTO, BEIJING, BANGKOK], { destination: "京都" })).toHaveLength(1);
    expect(matchTravels([KYOTO, BEIJING, BANGKOK], { destination: "日本 京都" })[0].name).toBe(
      "京都五日"
    );
    expect(matchTravels([KYOTO, BEIJING, BANGKOK], { destination: "日本 北京" })).toHaveLength(0);
    // 名称也参与匹配：「五日」只出现在旅行名称里
    expect(matchTravels([KYOTO, BEIJING, BANGKOK], { destination: "五日" })[0].name).toBe("京都五日");
  });

  it("日期落在行程闭区间内才算命中（首尾两天都算）", () => {
    const q = (date: string) => matchTravels([KYOTO, BANGKOK], { date }).map((t) => t.name);
    expect(q("2026-04-01")).toEqual(["京都五日"]);
    expect(q("2026-04-03")).toEqual(["京都五日", "曼谷慢游"]);
    expect(q("2026-04-05")).toEqual(["京都五日", "曼谷慢游"]);
    expect(q("2026-04-06")).toEqual(["曼谷慢游"]);
    expect(q("2026-04-08")).toEqual(["曼谷慢游"]);
    expect(q("2026-04-09")).toEqual([]);
    expect(q("2026-03-31")).toEqual([]);
  });

  it("人数精确匹配，0 或空值视为不筛选", () => {
    expect(matchTravels([KYOTO, BEIJING, BANGKOK], { travelers: 2 }).map((t) => t.name)).toEqual([
      "京都五日",
      "曼谷慢游",
    ]);
    expect(matchTravels([KYOTO, BEIJING], { travelers: 4 }).map((t) => t.name)).toEqual(["北京周末"]);
    expect(matchTravels([KYOTO, BEIJING], { travelers: null })).toHaveLength(2);
    expect(matchTravels([KYOTO, BEIJING], { travelers: 0 })).toHaveLength(2);
  });

  it("多个条件是「并且」的关系", () => {
    expect(
      matchTravels([KYOTO, BEIJING, BANGKOK], { destination: "曼谷", travelers: 2 })[0].name
    ).toBe("曼谷慢游");
    expect(
      matchTravels([KYOTO, BEIJING, BANGKOK], { destination: "北京", travelers: 2 })
    ).toHaveLength(0);
    expect(
      matchTravels([KYOTO, BEIJING, BANGKOK], { date: "2026-05-02", travelers: 4 })[0].name
    ).toBe("北京周末");
  });

  it("关键词大小写、全角标点都能容忍", () => {
    expect(queryTokens(" Kyoto,日本、大阪 ")).toEqual(["kyoto", "日本", "大阪"]);
    expect(matchTravels([{ ...KYOTO, destination: "Kyoto, Japan" }], { destination: "KYOTO" })).toHaveLength(1);
  });
});

describe("搜索 · 参数校验", () => {
  it("日期格式或真实性不对时报中文错误", () => {
    expect(() => parseTravelQuery({ date: "2026-4-1" })).toThrow(/日期格式/);
    expect(() => parseTravelQuery({ date: "2026-02-31" })).toThrow(/日期格式/);
    expect(() => parseTravelQuery({ date: "2026-04-01" })).not.toThrow();
  });

  it("人数必须是大于 0 的整数", () => {
    expect(() => parseTravelQuery({ travelers: "0" })).toThrow(/大于 0 的整数/);
    expect(() => parseTravelQuery({ travelers: "-2" })).toThrow(/大于 0 的整数/);
    expect(() => parseTravelQuery({ travelers: "2.5" })).toThrow(/大于 0 的整数/);
    expect(parseTravelQuery({ travelers: "3" }).travelers).toBe(3);
  });

  it("空参数归一化为「无条件」", () => {
    expect(parseTravelQuery({})).toEqual({ destination: "", date: null, travelers: null });
  });
});

describe("搜索 · 服务层", () => {
  it("从库里按条件筛出旅行，返回精简结构", async () => {
    await seedTravel(owner, KYOTO);
    await seedTravel(owner, BEIJING);

    const res = await searchTravels({ destination: "京都" });
    expect(res.total).toBe(1);
    expect(res.travels[0]).toMatchObject({
      name: "京都五日",
      destination: "日本·京都",
      travelerCount: 2,
      hasActiveItinerary: false,
    });
    expect(res.query).toEqual({ destination: "京都", date: null, travelers: null });
  });

  it("条件无结果时返回空数组而不是报错", async () => {
    await seedTravel(owner, KYOTO);
    const res = await searchTravels({ destination: "冰岛" });
    expect(res).toEqual({
      travels: [],
      total: 0,
      query: { destination: "冰岛", date: null, travelers: null },
    });
  });
});

describe("搜索 · 接口边界", () => {
  it("GET 返回 { ok: true, data } 信封，并带上命中数量", async () => {
    await seedTravel(owner, KYOTO);
    await seedTravel(owner, BEIJING);

    const res = await searchRoute.GET(
      get("http://localhost/api/travels/search?destination=%E5%8C%97%E4%BA%AC&travelers=4")
    );
    const body = (await res.json()) as {
      ok: boolean;
      data: { total: number; travels: Array<{ name: string }> };
    };
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.total).toBe(1);
    expect(body.data.travels[0].name).toBe("北京周末");
  });

  it("坏日期返回 400 和中文提示，不是 500", async () => {
    const res = await searchRoute.GET(get("http://localhost/api/travels/search?date=2026-02-31"));
    const body = (await res.json()) as { ok: boolean; error: { code: string; message: string } };
    expect(res.status).toBe(400);
    expect(body.ok).toBe(false);
    expect(body.error.message).toMatch(/日期格式/);
  });

  it("空查询等价于列出全部旅行", async () => {
    await seedTravel(owner, KYOTO);
    await seedTravel(owner, BANGKOK);
    const res = await searchRoute.GET(get("http://localhost/api/travels/search"));
    const body = (await res.json()) as { data: { total: number } };
    expect(body.data.total).toBe(2);
  });
});
