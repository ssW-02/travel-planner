import { rawPrisma } from "@/lib/db";
import { currentUserId } from "@/lib/auth/context";
import { Errors } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validation";
import { shareInviteSchema, shareRespondSchema } from "@/lib/validation";
import type { Travel, TravelShare, User } from "@prisma/client";

/**
 * 行程共享/协作的服务层。
 *
 * 这里全部走 rawPrisma（不带租户过滤）+ 显式权限校验，
 * 因为共享天生是跨账号操作：发邀请时必须能查到「别人的行程」，
 * 而租户扩展会把这些行过滤掉。用带扩展的 prisma 会在第 40 行就拿到 null。
 *
 * 权限模型（v1，从简）：
 * - owner：邀请 / 移除成员 / 查看成员
 * - 协作者（accepted）：读写行程全部内容（靠 lib/db.ts 的 travelScope 放行）、
 *   查看成员、退出协作；不能邀请、不能移除别人
 * - 被邀请未接受（pending）：只能看到邀请卡片，看不到行程任何内容
 */

function me(): string {
  const userId = currentUserId();
  if (!userId) throw Errors.unauthorized();
  return userId;
}

function normalizeUsername(u: string) {
  return u.normalize("NFKC").trim().toLowerCase();
}

/** 行程对 userId 可见：自己的，或有一条 accepted 共享。查不到/无权限统一报「不存在」 */
async function accessibleTravelOrThrow(travelId: string, userId: string): Promise<Travel> {
  const travel = await rawPrisma.travel.findUnique({ where: { id: travelId } });
  if (!travel) throw Errors.notFound("旅行");
  if (travel.ownerId !== userId) {
    const share = await rawPrisma.travelShare.findUnique({
      where: { travelId_userId: { travelId, userId } },
    });
    if (!share || share.status !== "accepted") {
      // 不区分「不存在」和「无权限」，避免探测别人的行程 id
      throw Errors.notFound("旅行");
    }
  }
  return travel;
}

/** 只有行程创建者能管理成员 */
async function ownedTravelOrThrow(travelId: string, userId: string): Promise<Travel> {
  const travel = await rawPrisma.travel.findUnique({ where: { id: travelId } });
  if (!travel) throw Errors.notFound("旅行");
  if (travel.ownerId !== userId) throw Errors.forbidden("只有行程创建者可以管理同行者");
  return travel;
}

function userBrief(u: User) {
  return { id: u.id, username: u.username, displayName: u.displayName };
}

function shareBrief(s: TravelShare, user: User) {
  return {
    id: s.id,
    userId: s.userId,
    username: user.username,
    displayName: user.displayName,
    role: s.role,
    status: s.status,
    createdAt: s.createdAt,
  };
}

/** 当前用户在这份行程里的身份，前端用来决定显示「邀请」还是「退出」 */
export async function listShares(travelId: string) {
  const userId = me();
  const travel = await accessibleTravelOrThrow(travelId, userId);
  const [owner, shares] = await Promise.all([
    travel.ownerId
      ? rawPrisma.user.findUnique({ where: { id: travel.ownerId } })
      : Promise.resolve(null),
    rawPrisma.travelShare.findMany({
      where: { travelId, status: { not: "revoked" } },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const myShare = shares.find((s) => s.userId === userId);
  return {
    myRole: travel.ownerId === userId ? "owner" : "editor",
    owner: owner ? userBrief(owner) : null,
    members: shares.map((s) => shareBrief(s, s.user)),
    // 协作者「退出协作」按钮要用；owner 恒为 null
    myShareId: myShare?.id ?? null,
  };
}

/** owner 按用户名邀请协作者 */
export async function inviteMember(travelId: string, raw: unknown) {
  const userId = me();
  const travel = await ownedTravelOrThrow(travelId, userId);
  const input = parseOrThrow(shareInviteSchema, raw);

  const target = await rawPrisma.user.findUnique({
    where: { usernameKey: normalizeUsername(input.username) },
  });
  if (!target) throw Errors.invalid("找不到这个用户，请确认用户名");
  if (target.id === travel.ownerId) throw Errors.invalid("不能邀请自己，你本来就是行程的主人");

  const existing = await rawPrisma.travelShare.findUnique({
    where: { travelId_userId: { travelId, userId: target.id } },
  });
  if (existing) {
    if (existing.status === "accepted") throw Errors.invalid("该用户已在协作中");
    if (existing.status === "pending") throw Errors.invalid("已经邀请过该用户，等对方接受即可");
    // revoked：原来的记录复活成 pending，不再另开一行（有唯一约束）
    const revived = await rawPrisma.travelShare.update({
      where: { id: existing.id },
      data: { status: "pending", invitedById: userId, updatedAt: new Date() },
    });
    return shareBrief(revived, target);
  }

  const share = await rawPrisma.travelShare.create({
    data: {
      travelId,
      userId: target.id,
      role: "editor",
      status: "pending",
      invitedById: userId,
    },
  });
  return shareBrief(share, target);
}

/** 被邀请人视角：所有待接受的邀请（带行程概要，此时行程还不对他放行） */
export async function listMyInvitations() {
  const userId = me();
  const shares = await rawPrisma.travelShare.findMany({
    where: { userId, status: "pending" },
    include: {
      travel: { select: { id: true, name: true, destination: true, startDate: true, endDate: true } },
      user: true, // 占位保持 include 结构稳定；真正要的名字在 invitedBy
    },
    orderBy: { createdAt: "desc" },
  });
  const inviterIds = [...new Set(shares.map((s) => s.invitedById))];
  const inviters = await rawPrisma.user.findMany({ where: { id: { in: inviterIds } } });
  const inviterMap = new Map(inviters.map((u) => [u.id, u]));

  return shares.map((s) => ({
    id: s.id,
    travel: s.travel,
    role: s.role,
    inviter: inviterMap.get(s.invitedById)
      ? userBrief(inviterMap.get(s.invitedById)!)
      : null,
    createdAt: s.createdAt,
  }));
}

/** 被邀请人接受 / 拒绝 */
export async function respondInvitation(shareId: string, raw: unknown) {
  const userId = me();
  const input = parseOrThrow(shareRespondSchema, raw);

  const share = await rawPrisma.travelShare.findUnique({ where: { id: shareId } });
  if (!share || share.userId !== userId) throw Errors.notFound("邀请");
  if (share.status !== "pending") throw Errors.invalid("这条邀请已经处理过了");

  if (input.action === "accept") {
    await rawPrisma.travelShare.update({
      where: { id: share.id },
      data: { status: "accepted", updatedAt: new Date() },
    });
    return { accepted: true };
  }
  // 拒绝不留痕迹，owner 下次还能重新邀请
  await rawPrisma.travelShare.delete({ where: { id: share.id } });
  return { declined: true };
}

/**
 * 移除成员：owner 可以移除任何人（含撤销待接受的邀请）；
 * 协作者只能把自己移出去（退出协作）。
 */
export async function removeMember(travelId: string, shareId: string) {
  const userId = me();
  const travel = await accessibleTravelOrThrow(travelId, userId);

  const share = await rawPrisma.travelShare.findUnique({ where: { id: shareId } });
  if (!share || share.travelId !== travelId) throw Errors.notFound("成员");

  const isOwner = travel.ownerId === userId;
  const isSelf = share.userId === userId;
  if (!isOwner && !isSelf) {
    throw Errors.forbidden("只有行程创建者可以移除其他成员");
  }
  if (isSelf && !isOwner && share.status !== "accepted") {
    throw Errors.invalid("你不在协作中，无需退出");
  }

  await rawPrisma.travelShare.update({
    where: { id: share.id },
    data: { status: "revoked", updatedAt: new Date() },
  });
  return { removed: true };
}
