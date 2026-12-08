import { beforeEach, describe, expect, it } from "vitest";

import * as travelsRoute from "@/app/api/travels/route";
import * as travelRoute from "@/app/api/travels/[id]/route";
import * as overviewRoute from "@/app/api/travels/[id]/overview/route";
import * as resourcesRoute from "@/app/api/travels/[id]/resources/route";
import * as activityRoute from "@/app/api/activities/[id]/route";
import * as groupRoute from "@/app/api/groups/route";
import * as searchRoute from "@/app/api/travels/search/route";

import { cookieFor, createTestUser, resetDb } from "./helpers";
import { prisma } from "@/lib/db";

function ctx(id: string) {
  return { params: Promise.resolve({ id }) };
}

function req(cookie: string, url: string, method = "GET", body?: unknown) {
  return new Request(`http://127.0.0.1${url}`, {
    method,
    headers: {
      "content-type": "application/json",
      cookie,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function read(res: Response) {
  return { status: res.status, body: (await res.json()) as any };
}

const travelInput = {
  name: "A 的京都行",
  destination: "日本·京都",
  startDate: "2026-04-01",
  endDate: "2026-04-03",
  travelerCount: 2,
  preferences: ["景点为主"],
  travelPace: "normal",
};

let alice = { id: "" };
let bob = { id: "" };
let aliceCookie = "";
let bobCookie = "";

/** 造一份属于 A 的完整数据：旅行 + 行程 + 一条活动 */
async function seedAliceTravel() {
  const travel = await prisma.travel.create({
    data: { ...travelInput, preferences: JSON.stringify(travelInput.preferences), ownerId: alice.id },
  });
  const itinerary = await prisma.itinerary.create({
    data: { travelId: travel.id, name: "主线", status: "active" },
  });
  const activity = await prisma.activity.create({
    data: {
      itineraryId: itinerary.id,
      title: "清水寺",
      category: "attraction",
      travelDate: "2026-04-01",
    },
  });
  return { travel, itinerary, activity };
}

beforeEach(async () => {
  await resetDb();
  const a = await createTestUser({ username: "alice" });
  const b = await createTestUser({ username: "bob" });
  alice = a.user;
  bob = b.user;
  aliceCookie = await cookieFor(alice.id);
  bobCookie = await cookieFor(bob.id);
});

describe("多用户隔离 · 顶层实体", () => {
  it("列表只返回自己的旅行，搜索也只在自己的库里找", async () => {
    await seedAliceTravel();

    const mine = await read(await travelsRoute.GET(req(aliceCookie, "/api/travels")));
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].name).toBe("A 的京都行");

    const others = await read(await travelsRoute.GET(req(bobCookie, "/api/travels")));
    expect(others.body.data).toHaveLength(0);

    const search = await read(
      await searchRoute.GET(req(bobCookie, "/api/travels/search?destination=%E4%BA%AC%E9%83%BD"))
    );
    expect(search.body.data.total).toBe(0);
  });

  it("直接拿别人的 id 读、改、删都返回 404，不会泄露「这条存在」", async () => {
    const { travel } = await seedAliceTravel();

    const readByBob = await read(
      await travelRoute.GET(req(bobCookie, `/api/travels/${travel.id}`), ctx(travel.id))
    );
    expect(readByBob.status).toBe(404);
    expect(readByBob.body.error.code).toBe("NOT_FOUND");

    const patchByBob = await read(
      await travelRoute.PATCH(
        req(bobCookie, `/api/travels/${travel.id}`, "PATCH", { name: "被改了" }),
        ctx(travel.id)
      )
    );
    expect(patchByBob.status).toBe(404);

    const deleteByBob = await read(
      await travelRoute.DELETE(req(bobCookie, `/api/travels/${travel.id}`, "DELETE"), ctx(travel.id))
    );
    expect(deleteByBob.status).toBe(404);

    // A 的数据没有任何变化
    const still = await prisma.travel.findUnique({ where: { id: travel.id } });
    expect(still?.name).toBe("A 的京都行");
  });

  it("新建的旅行自动挂到当前账号名下", async () => {
    const res = await read(
      await travelsRoute.POST(req(bobCookie, "/api/travels", "POST", travelInput))
    );
    expect(res.status).toBe(200);
    expect(res.body.data.ownerId).toBe(bob.id);

    const aliceList = await read(await travelsRoute.GET(req(aliceCookie, "/api/travels")));
    expect(aliceList.body.data).toHaveLength(0);
  });
});

describe("多用户隔离 · 子资源顺着父级判定", () => {
  it("别人的概览、资源列表都按 404 处理", async () => {
    const { travel } = await seedAliceTravel();

    const overview = await read(
      await overviewRoute.GET(req(bobCookie, `/api/travels/${travel.id}/overview`), ctx(travel.id))
    );
    expect(overview.status).toBe(404);

    const resources = await read(
      await resourcesRoute.GET(req(bobCookie, `/api/travels/${travel.id}/resources`), ctx(travel.id))
    );
    expect(resources.status).toBe(404);
  });

  it("按活动 id 直接改别人的行程项也被挡住", async () => {
    const { activity } = await seedAliceTravel();

    const patched = await read(
      await activityRoute.PATCH(
        req(bobCookie, `/api/activities/${activity.id}`, "PATCH", { title: "被改了" }),
        ctx(activity.id)
      )
    );
    expect(patched.status).toBe(404);

    const deleted = await read(
      await activityRoute.DELETE(
        req(bobCookie, `/api/activities/${activity.id}`, "DELETE"),
        ctx(activity.id)
      )
    );
    expect(deleted.status).toBe(404);

    const still = await prisma.activity.findUnique({ where: { id: activity.id } });
    expect(still?.title).toBe("清水寺");
  });

  it("分组也按账号隔离：看到的是自己的那份", async () => {
    await groupRoute.POST(req(aliceCookie, "/api/groups", "POST", { name: "A 的分组" }));

    const aGroups = await read(await groupRoute.GET(req(aliceCookie, "/api/groups")));
    expect(aGroups.body.data.groups.map((g: any) => g.name)).toEqual(["A 的分组"]);
    expect(aGroups.body.data.travels).toHaveLength(0);

    const bGroups = await read(await groupRoute.GET(req(bobCookie, "/api/groups")));
    expect(bGroups.body.data.groups).toHaveLength(0);
    expect(bGroups.body.data.travels).toHaveLength(0);
  });
});

describe("多用户隔离 · 未登录", () => {
  it("没有会话时所有业务接口都返回 401", async () => {
    const anonymous = new Request("http://127.0.0.1/api/travels");
    const list = await read(await travelsRoute.GET(anonymous));
    expect(list.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHORIZED");

    const post = await read(
      await travelsRoute.POST(
        new Request("http://127.0.0.1/api/travels", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(travelInput),
        })
      )
    );
    expect(post.status).toBe(401);
  });
});
