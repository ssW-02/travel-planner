import type { Resource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { normalizeName } from "@/lib/utils";
import { parseOrThrow, resourceInputSchema } from "@/lib/validation";
import { getTravelOrThrow } from "./travel";
import { runInTx } from "@/lib/db/tx";

export type ResourceDTO = Resource & {
  sourceLinks: Array<{
    sourceId: string;
    quote: string | null;
    title: string;
    sourceType: string;
  }>;
  activityCount: number;
};

type ResourceRow = Resource & {
  sourceLinks?: Array<{
    quote: string | null;
    source: { id: string; title: string; sourceType: string };
  }>;
  _count?: { activities: number };
};

export function serializeResource(r: ResourceRow): ResourceDTO {
  return {
    ...r,
    sourceLinks: (r.sourceLinks ?? []).map((l) => ({
      sourceId: l.source.id,
      quote: l.quote,
      title: l.source.title,
      sourceType: l.source.sourceType,
    })),
    activityCount: r._count?.activities ?? 0,
  };
}

const includeShape = {
  sourceLinks: { include: { source: { select: { id: true, title: true, sourceType: true } } } },
  _count: { select: { activities: true } },
} as const;

export async function listResources(
  travelId: string,
  filter: { category?: string; status?: string; q?: string } = {}
) {
  await getTravelOrThrow(travelId);
  const where: Record<string, unknown> = { travelId };
  if (filter.category && filter.category !== "all") where.category = filter.category;
  if (filter.status && filter.status !== "all") where.userStatus = filter.status;
  if (filter.q && filter.q.trim()) {
    const q = filter.q.trim();
    where.OR = [
      { name: { contains: q } },
      { address: { contains: q } },
      { description: { contains: q } },
    ];
  }

  const rows = await prisma.resource.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    include: includeShape,
  });
  return rows.map(serializeResource);
}

export async function getResourceOrThrow(id: string) {
  const r = await prisma.resource.findUnique({ where: { id }, include: includeShape });
  if (!r) throw Errors.notFound("资源");
  return r;
}

export async function getResourceDetail(id: string) {
  return serializeResource(await getResourceOrThrow(id));
}

export async function createResource(travelId: string, raw: unknown) {
  const travel = await getTravelOrThrow(travelId);
  const input = parseOrThrow(resourceInputSchema, raw);
  const r = await prisma.resource.create({
    data: {
      travelId,
      name: input.name,
      nameNormalized: normalizeName(input.name),
      category: input.category,
      address: input.address ?? null,
      description: input.description ?? null,
      recommendationReason: input.recommendationReason ?? null,
      estimatedDuration: input.estimatedDuration ?? null,
      userStatus: input.userStatus ?? "want",
    },
    include: includeShape,
  });
  void travel;
  return serializeResource(r);
}

/**
 * 更新资源。注意：绝不触碰 activities —— 资源状态与行程项目状态相互独立（PRD 5.4）。
 */
export async function updateResource(id: string, raw: unknown) {
  await getResourceOrThrow(id);
  const patch = parseOrThrow(resourceInputSchema.partial(), raw);

  const data: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    data.name = patch.name;
    data.nameNormalized = normalizeName(patch.name);
  }
  if (patch.category !== undefined) data.category = patch.category;
  if (patch.address !== undefined) data.address = patch.address;
  if (patch.description !== undefined) data.description = patch.description;
  if (patch.recommendationReason !== undefined)
    data.recommendationReason = patch.recommendationReason;
  if (patch.estimatedDuration !== undefined) data.estimatedDuration = patch.estimatedDuration;
  if (patch.userStatus !== undefined) data.userStatus = patch.userStatus;

  const r = await prisma.resource.update({ where: { id }, data, include: includeShape });
  return serializeResource(r);
}

export async function deleteResource(id: string) {
  await getResourceOrThrow(id);
  await prisma.resource.delete({ where: { id } });
  return { deleted: true };
}

/** 疑似重复：同一旅行内归一化名称相同的资源 */
export async function findDuplicates(travelId: string) {
  await getTravelOrThrow(travelId);
  const groups = await prisma.resource.groupBy({
    by: ["nameNormalized"],
    where: { travelId },
    _count: { _all: true },
    having: { nameNormalized: { _count: { gt: 1 } } },
  });
  if (groups.length === 0) return [];

  const keys = groups.map((g) => g.nameNormalized);
  const rows = await prisma.resource.findMany({
    where: { travelId, nameNormalized: { in: keys } },
    include: includeShape,
    orderBy: { createdAt: "asc" },
  });
  return keys.map((key) => ({
    nameNormalized: key,
    resources: rows.filter((r) => r.nameNormalized === key).map(serializeResource),
  }));
}

/**
 * 合并重复资源：以 primary 为主，迁移来源关联与行程引用，删除其余记录。
 * 合并不会删除任何行程项目（PRD 5.4「去重不能误删用户已确认的信息」）。
 */
export async function mergeResources(primaryId: string, mergeIds: string[]) {
  const primary = await getResourceOrThrow(primaryId);
  const ids = mergeIds.filter((id) => id !== primaryId);
  if (ids.length === 0) throw Errors.invalid("请至少选择一条要合并的资源");

  const others = await prisma.resource.findMany({ where: { id: { in: ids } } });
  if (others.length !== ids.length) throw Errors.notFound("资源");
  if (others.some((o) => o.travelId !== primary.travelId)) {
    throw Errors.invalid("只能合并同一旅行下的资源");
  }

  const result = await runInTx(async (tx) => {
    let movedLinks = 0;
    let movedActivities = 0;

    for (const other of others) {
      const links = await tx.resourceSource.findMany({ where: { resourceId: other.id } });
      for (const link of links) {
        const exists = await tx.resourceSource.findUnique({
          where: { resourceId_sourceId: { resourceId: primary.id, sourceId: link.sourceId } },
        });
        if (exists) {
          if (!exists.quote && link.quote) {
            await tx.resourceSource.update({ where: { id: exists.id }, data: { quote: link.quote } });
          }
          await tx.resourceSource.delete({ where: { id: link.id } });
        } else {
          await tx.resourceSource.update({
            where: { id: link.id },
            data: { resourceId: primary.id },
          });
          movedLinks += 1;
        }
      }

      const activities = await tx.activity.findMany({ where: { resourceId: other.id } });
      if (activities.length > 0) {
        await tx.activity.updateMany({
          where: { resourceId: other.id },
          data: { resourceId: primary.id },
        });
        movedActivities += activities.length;
      }

      await tx.resource.delete({ where: { id: other.id } });
    }

    const updated = await tx.resource.update({
      where: { id: primary.id },
      data: {
        address: primary.address ?? others.find((o) => o.address)?.address ?? null,
        description: primary.description ?? others.find((o) => o.description)?.description ?? null,
        recommendationReason:
          primary.recommendationReason ??
          others.find((o) => o.recommendationReason)?.recommendationReason ??
          null,
        estimatedDuration:
          primary.estimatedDuration ?? others.find((o) => o.estimatedDuration)?.estimatedDuration ?? null,
      },
      include: includeShape,
    });

    return { updated, movedLinks, movedActivities };
  });

  return {
    resource: serializeResource(result.updated),
    mergedCount: ids.length,
    movedLinks: result.movedLinks,
    movedActivities: result.movedActivities,
  };
}
