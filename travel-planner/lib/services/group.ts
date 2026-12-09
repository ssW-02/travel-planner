import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { isGroupIcon, type GroupIconKey } from "@/lib/constants";
import { runInTx } from "@/lib/db/tx";

export type TravelGroupDTO = {
  id: string;
  name: string;
  icon: string;
  sortOrder: number;
  travelCount: number;
  createdAt: string;
  updatedAt: string;
};

const MAX_NAME = 24;

export function normalizeGroupName(raw: unknown): string {
  const name = String(raw ?? "").trim();
  if (!name) throw Errors.invalid("分组名称不能为空");
  if (name.length > MAX_NAME) throw Errors.invalid(`分组名称不能超过 ${MAX_NAME} 个字`);
  return name;
}

export function normalizeGroupIcon(raw: unknown): GroupIconKey {
  return isGroupIcon(raw) ? raw : "folder";
}

/** 分组列表，带旅行数量，按 sortOrder 再按创建时间排 */
export async function listGroups(): Promise<TravelGroupDTO[]> {
  const groups = await prisma.travelGroup.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { travels: true } } },
  });
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    icon: g.icon,
    sortOrder: g.sortOrder,
    travelCount: g._count.travels,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  }));
}

export async function createGroup(raw: { name?: unknown; icon?: unknown }) {
  const name = normalizeGroupName(raw.name);
  const icon = normalizeGroupIcon(raw.icon);

  const last = await prisma.travelGroup.findFirst({ orderBy: { sortOrder: "desc" } });
  const group = await prisma.travelGroup.create({
    data: { name, icon, sortOrder: (last?.sortOrder ?? -1) + 1 },
  });

  return {
    id: group.id,
    name: group.name,
    icon: group.icon,
    sortOrder: group.sortOrder,
    travelCount: 0,
    createdAt: group.createdAt.toISOString(),
    updatedAt: group.updatedAt.toISOString(),
  } satisfies TravelGroupDTO;
}

export async function updateGroup(
  id: string,
  raw: { name?: unknown; icon?: unknown; sortOrder?: unknown }
) {
  const current = await prisma.travelGroup.findUnique({ where: { id } });
  if (!current) throw Errors.notFound("分组");

  const data: Record<string, unknown> = {};
  if (raw.name !== undefined) data.name = normalizeGroupName(raw.name);
  if (raw.icon !== undefined) data.icon = normalizeGroupIcon(raw.icon);
  if (raw.sortOrder !== undefined) {
    const n = Number(raw.sortOrder);
    if (!Number.isFinite(n)) throw Errors.invalid("排序值必须是数字");
    data.sortOrder = Math.trunc(n);
  }

  const group = await prisma.travelGroup.update({ where: { id }, data });
  return {
    id: group.id,
    name: group.name,
    icon: group.icon,
    sortOrder: group.sortOrder,
    createdAt: group.createdAt.toISOString(),
    updatedAt: group.updatedAt.toISOString(),
  };
}

/**
 * 删除分组只解除归属，绝不连坐删旅行。
 * 数据库层是 onDelete: SetNull，这里再显式清一次，保证行为不依赖引擎细节。
 */
export async function deleteGroup(id: string) {
  const group = await prisma.travelGroup.findUnique({ where: { id } });
  if (!group) throw Errors.notFound("分组");

  const moved = await runInTx(async (tx) => {
    const affected = await tx.travel.count({ where: { groupId: id } });
    await tx.travel.updateMany({ where: { groupId: id }, data: { groupId: null } });
    await tx.travelGroup.delete({ where: { id } });
    return affected;
  });

  return { deleted: true, ungroupedTravels: moved };
}

/** 把旅行放进某个分组；groupId 传 null 表示移出分组 */
export async function assignTravelGroup(travelId: string, groupId: string | null) {
  const travel = await prisma.travel.findUnique({ where: { id: travelId } });
  if (!travel) throw Errors.notFound("旅行");

  if (groupId) {
    const group = await prisma.travelGroup.findUnique({ where: { id: groupId } });
    if (!group) throw Errors.invalid("分组不存在，可能已被删除");
  }

  const updated = await prisma.travel.update({
    where: { id: travelId },
    data: { groupId },
  });
  return { id: updated.id, groupId: updated.groupId };
}

/** 首页用：分组 + 未分组旅行，一次取全 */
export async function getHomeGroups() {
  const [groups, travels] = await Promise.all([
    listGroups(),
    prisma.travel.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        _count: { select: { sources: true, resources: true } },
        // 空行程不算「已有行程」，与概览页口径保持一致
        itineraries: { where: { status: "active", activities: { some: {} } }, select: { id: true } },
      },
    }),
  ]);

  return {
    groups,
    travels: travels.map((t) => ({
      id: t.id,
      name: t.name,
      destination: t.destination,
      startDate: t.startDate,
      endDate: t.endDate,
      travelerCount: t.travelerCount,
      groupId: t.groupId,
      coverUrl: t.coverUrl ?? null,
      sourceCount: t._count.sources,
      resourceCount: t._count.resources,
      hasActiveItinerary: t.itineraries.length > 0,
      updatedAt: t.updatedAt.toISOString(),
    })),
  };
}
