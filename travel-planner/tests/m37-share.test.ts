import { beforeEach, describe, expect, it } from "vitest";

// 行程共享/协作：这是唯一跨账号的功能，全部从 HTTP 层打，
// 权限行为（谁能看、谁能改）才算真的被验证过。

import * as sharesRoute from "@/app/api/travels/[id]/shares/route";
import * as shareItemRoute from "@/app/api/travels/[id]/shares/[shareId]/route";
import * as invitationsRoute from "@/app/api/shares/invitations/route";
import * as respondRoute from "@/app/api/shares/[id]/respond/route";

import { cookieFor, createTestUser, resetDb, seedTravel } from "./helpers";
import { runAsUser } from "@/lib/auth/context";
import { listTravels, getTravel, updateTravel, deleteTravel } from "@/lib/services/travel";
import { createTextSource } from "@/lib/services/source";
import { prisma } from "@/lib/db";

beforeEach(resetDb);

function req(url: string, init: RequestInit = {}) {
  return new Request(url, { ...init });
}

async function call<P extends object>(
  handler: (r: Request, c: { params: Promise<P> }) => Promise<Response>,
  url: string,
  params: P,
  init: RequestInit = {}
) {
  return handler(req(url, init), { params: Promise.resolve(params) });
}

async function data(res: Response) {
  return (await res.json()) as {
    ok: boolean;
    data?: any;
    error?: { code: string; message: string };
  };
}

async function setup() {
  const { user: owner } = await createTestUser({ username: "owner" });
  const { user: bob } = await createTestUser({ username: "bob" });
  const { user: mallory } = await createTestUser({ username: "mallory" });
  const travel = await seedTravel(owner, { name: "京都五日" });
  return { owner, bob, mallory, travel };
}

describe("邀请流程", () => {
  it("owner 邀请 bob → bob 收到带行程名的邀请 → 接受后行程出现在他的列表里", async () => {
    const { owner, bob, travel } = await setup();

    const invited = await call(
      sharesRoute.POST,
      "http://x/api/travels/t/shares",
      { id: travel.id },
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: await cookieFor(owner.id) },
        body: JSON.stringify({ username: "Bob" }), // 大小写不敏感
      }
    );
    expect(invited.status).toBe(200);
    const invitedBody = await data(invited);
    expect(invitedBody.data.status).toBe("pending");
    expect(invitedBody.data.username).toBe("bob");

    // bob 的待办邀请里有行程概要
    const inbox = await call(
      invitationsRoute.GET,
      "http://x/api/shares/invitations",
      {},
      { headers: { cookie: await cookieFor(bob.id) } }
    );
    const inboxBody = await data(inbox);
    expect(inboxBody.data).toHaveLength(1);
    expect(inboxBody.data[0].travel.name).toBe("京都五日");
    expect(inboxBody.data[0].inviter.username).toBe("owner");

    // 接受前：bob 看不到行程
    const beforeAccept = await runAsUser(bob.id, () => listTravels());
    expect(beforeAccept.map((t) => t.id)).not.toContain(travel.id);

    // 接受
    const shareId = invitedBody.data.id;
    const accept = await call(
      respondRoute.POST,
      "http://x/api/shares/s/respond",
      { id: shareId },
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: await cookieFor(bob.id) },
        body: JSON.stringify({ action: "accept" }),
      }
    );
    expect(accept.status).toBe(200);

    // 接受后：行程出现在 bob 的列表，详情也能读
    const afterAccept = await runAsUser(bob.id, () => listTravels());
    expect(afterAccept.map((t) => t.id)).toContain(travel.id);
    const detail = await runAsUser(bob.id, () => getTravel(travel.id));
    expect(detail.name).toBe("京都五日");
  });

  it("接受后协作者可以编辑行程内容，但不能删除行程", async () => {
    const { owner, bob, travel } = await setup();
    const share = await prisma.travelShare.create({
      data: { travelId: travel.id, userId: bob.id, role: "editor", status: "accepted", invitedById: owner.id },
    });

    // 协作编辑：改名 + 添加资料
    const updated = await runAsUser(bob.id, () =>
      updateTravel(travel.id, { name: "京都六日" })
    );
    expect(updated.travel.name).toBe("京都六日");
    await runAsUser(bob.id, () =>
      createTextSource(travel.id, { title: "清水寺攻略", text: "门票500日元" })
    );

    // 成员接口告诉前端「我的成员记录」，退出按钮依赖它
    const info = await runAsUser(bob.id, () => import("@/lib/services/share").then(m => m.listShares(travel.id)));
    expect(info.myRole).toBe("editor");
    expect(info.myShareId).toBe(share.id);

    // 删除整份行程是所有者专属，协作者拿到明确的 403 文案
    await expect(runAsUser(bob.id, () => deleteTravel(travel.id))).rejects.toThrow(
      /只有行程创建者可以删除行程/
    );
    // owner 那边行程还在
    const still = await runAsUser(owner.id, () => getTravel(travel.id));
    expect(still.name).toBe("京都六日");
  });

  it("邀请的边界：查无此人、邀请自己、重复邀请、非 owner 邀请都被拦", async () => {
    const { owner, bob, travel } = await setup();
    const cookie = await cookieFor(owner.id);

    const noUser = await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ username: "nobody" }),
    });
    expect(noUser.status).toBe(400);

    const self = await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ username: "owner" }),
    });
    expect(self.status).toBe(400);

    await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ username: "bob" }),
    });
    const dup = await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ username: "bob" }),
    });
    expect(dup.status).toBe(400);
    expect((await data(dup)).error?.message ?? "").toContain("已经邀请过");

    // 协作者不能邀请别人 —— 先让 bob 接受
    await prisma.travelShare.updateMany({
      where: { travelId: travel.id, userId: bob.id },
      data: { status: "accepted" },
    });
    const byEditor = await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await cookieFor(bob.id) },
      body: JSON.stringify({ username: "mallory" }),
    });
    expect(byEditor.status).toBe(403);
  });

  it("无关用户连成员列表都看不到（不暴露行程存在性）", async () => {
    const { mallory, travel } = await setup();
    const res = await call(sharesRoute.GET, "http://x", { id: travel.id }, {
      headers: { cookie: await cookieFor(mallory.id) },
    });
    expect(res.status).toBe(404);
  });
});

describe("拒绝与移除", () => {
  it("bob 拒绝后邀请消失，owner 可再次邀请", async () => {
    const { owner, bob, travel } = await setup();
    const share = await prisma.travelShare.create({
      data: { travelId: travel.id, userId: bob.id, role: "editor", status: "pending", invitedById: owner.id },
    });

    const res = await call(respondRoute.POST, "http://x", { id: share.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await cookieFor(bob.id) },
      body: JSON.stringify({ action: "decline" }),
    });
    expect(res.status).toBe(200);

    const inbox = await runAsUser(bob.id, async () => {
      const r = await call(invitationsRoute.GET, "http://x", {}, {
        headers: { cookie: await cookieFor(bob.id) },
      });
      return (await data(r)).data;
    });
    expect(inbox).toHaveLength(0);

    // 拒绝不留 revoked 痕迹，owner 重新邀请会开新记录
    const again = await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await cookieFor(owner.id) },
      body: JSON.stringify({ username: "bob" }),
    });
    expect(again.status).toBe(200);
  });

  it("owner 移除协作者后，对方立即失去访问", async () => {
    const { owner, bob, travel } = await setup();
    const share = await prisma.travelShare.create({
      data: { travelId: travel.id, userId: bob.id, role: "editor", status: "accepted", invitedById: owner.id },
    });

    const res = await call(shareItemRoute.DELETE, "http://x", { id: travel.id, shareId: share.id }, {
      method: "DELETE",
      headers: { cookie: await cookieFor(owner.id) },
    });
    expect(res.status).toBe(200);

    const visible = await runAsUser(bob.id, () => listTravels());
    expect(visible.map((t) => t.id)).not.toContain(travel.id);
  });

  it("协作者可以退出协作，但不能移除别人", async () => {
    const { owner, bob, mallory, travel } = await setup();
    const bobShare = await prisma.travelShare.create({
      data: { travelId: travel.id, userId: bob.id, role: "editor", status: "accepted", invitedById: owner.id },
    });
    const malloryShare = await prisma.travelShare.create({
      data: { travelId: travel.id, userId: mallory.id, role: "editor", status: "accepted", invitedById: owner.id },
    });

    // bob 想移除 mallory：403
    const kick = await call(shareItemRoute.DELETE, "http://x", { id: travel.id, shareId: malloryShare.id }, {
      method: "DELETE",
      headers: { cookie: await cookieFor(bob.id) },
    });
    expect(kick.status).toBe(403);

    // bob 退出自己：200
    const leave = await call(shareItemRoute.DELETE, "http://x", { id: travel.id, shareId: bobShare.id }, {
      method: "DELETE",
      headers: { cookie: await cookieFor(bob.id) },
    });
    expect(leave.status).toBe(200);
    const visible = await runAsUser(bob.id, () => listTravels());
    expect(visible.map((t) => t.id)).not.toContain(travel.id);
    // mallory 不受影响
    const mallorySees = await runAsUser(mallory.id, () => listTravels());
    expect(mallorySees.map((t) => t.id)).toContain(travel.id);
  });

  it("被撤销后重新邀请会把 revoked 记录复活成 pending", async () => {
    const { owner, bob, travel } = await setup();
    await prisma.travelShare.create({
      data: { travelId: travel.id, userId: bob.id, role: "editor", status: "revoked", invitedById: owner.id },
    });

    const res = await call(sharesRoute.POST, "http://x", { id: travel.id }, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await cookieFor(owner.id) },
      body: JSON.stringify({ username: "bob" }),
    });
    expect(res.status).toBe(200);
    const count = await prisma.travelShare.count({ where: { travelId: travel.id, userId: bob.id } });
    expect(count).toBe(1); // 复活而不是新开一行
  });
});
