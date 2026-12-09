import type { Prisma } from "@prisma/client";
import { prisma, type DbClient } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { safeJson } from "@/lib/utils";
import { runInTx } from "@/lib/db/tx";

type Db = DbClient;

export type SnapshotActivity = {
  id: string;
  title: string;
  category: string;
  travelDate: string;
  startTime: string | null;
  endTime: string | null;
  duration: number | null;
  address: string | null;
  notes: string | null;
  status: string;
  isLocked: boolean;
  sortOrder: number;
  resourceId: string | null;
  reason: string | null;
  transportSuggestion: string | null;
};

export type ItinerarySnapshot = {
  travel: { id: string; name: string; destination: string; startDate: string; endDate: string };
  itinerary: { id: string; name: string; description: string | null; planNotes: string[] };
  activities: SnapshotActivity[];
  capturedAt: string;
};

export async function buildSnapshot(
  travelId: string,
  itineraryId: string,
  db: Db = prisma
): Promise<ItinerarySnapshot> {
  const travel = await db.travel.findUnique({ where: { id: travelId } });
  if (!travel) throw Errors.notFound("旅行");
  const itinerary = await db.itinerary.findUnique({ where: { id: itineraryId } });
  if (!itinerary) throw Errors.notFound("行程");

  const activities = await db.activity.findMany({
    where: { itineraryId },
    orderBy: [{ travelDate: "asc" }, { sortOrder: "asc" }],
  });

  return {
    travel: {
      id: travel.id,
      name: travel.name,
      destination: travel.destination,
      startDate: travel.startDate,
      endDate: travel.endDate,
    },
    itinerary: {
      id: itinerary.id,
      name: itinerary.name,
      description: itinerary.description,
      planNotes: safeJson<string[]>(itinerary.planNotes, []),
    },
    activities: activities.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      travelDate: a.travelDate,
      startTime: a.startTime,
      endTime: a.endTime,
      duration: a.duration,
      address: a.address,
      notes: a.notes,
      status: a.status,
      isLocked: a.isLocked,
      sortOrder: a.sortOrder,
      resourceId: a.resourceId,
      reason: a.reason,
      transportSuggestion: a.transportSuggestion,
    })),
    capturedAt: new Date().toISOString(),
  };
}

function comparable(snapshot: ItinerarySnapshot): string {
  return JSON.stringify(
    snapshot.activities.map((a) => ({ ...a, id: undefined }))
  );
}

export async function createSnapshot(
  travelId: string,
  itineraryId: string,
  changeType: string,
  description: string,
  db: Db = prisma
) {
  const snapshot = await buildSnapshot(travelId, itineraryId, db);
  const last = await db.planVersion.findFirst({
    where: { travelId },
    orderBy: { versionNumber: "desc" },
  });
  const versionNumber = (last?.versionNumber ?? 0) + 1;

  return db.planVersion.create({
    data: {
      travelId,
      itineraryId,
      versionNumber,
      snapshotData: JSON.stringify(snapshot),
      changeDescription: description,
      changeType,
    },
  });
}

/**
 * 改动正式行程前调用：若当前状态还没被任何版本记录过，先自动存档一次，
 * 确保「重要更新前保存版本快照」永远成立，历史不会断层。
 */
export async function ensureSnapshotCurrent(
  travelId: string,
  itineraryId: string,
  db: Db = prisma
) {
  const latest = await db.planVersion.findFirst({
    where: { travelId },
    orderBy: { versionNumber: "desc" },
  });
  const current = await buildSnapshot(travelId, itineraryId, db);
  if (!latest) {
    return createSnapshot(travelId, itineraryId, "manual", "自动存档：首次记录当前行程", db);
  }
  const prev = safeJson<ItinerarySnapshot | null>(latest.snapshotData, null);
  if (prev && comparable(prev) === comparable(current)) return null;
  return createSnapshot(travelId, itineraryId, "manual", "自动存档：更新前的行程状态", db);
}

export async function listVersions(travelId: string) {
  const rows = await prisma.planVersion.findMany({
    where: { travelId },
    orderBy: { versionNumber: "desc" },
  });
  return rows.map((v) => {
    const snap = safeJson<ItinerarySnapshot | null>(v.snapshotData, null);
    return {
      id: v.id,
      versionNumber: v.versionNumber,
      changeDescription: v.changeDescription,
      changeType: v.changeType,
      createdAt: v.createdAt,
      itineraryId: v.itineraryId,
      activityCount: snap?.activities.length ?? 0,
      travelRange: snap
        ? `${snap.travel.startDate} ~ ${snap.travel.endDate}`
        : null,
      readable: !!snap,
    };
  });
}

export async function getVersionDetail(versionId: string) {
  const v = await prisma.planVersion.findUnique({ where: { id: versionId } });
  if (!v) throw Errors.notFound("版本");
  const snapshot = safeJson<ItinerarySnapshot | null>(v.snapshotData, null);
  if (!snapshot) throw Errors.conflict("该版本的快照数据已损坏，无法读取");
  return { ...v, snapshot };
}

export type VersionDiffEntry = {
  type: "added" | "removed" | "changed" | "unchanged";
  title: string;
  date: string;
  changedFields: string[];
  before: SnapshotActivity | null;
  after: SnapshotActivity | null;
};

const COMPARE_FIELDS: Array<{ key: keyof SnapshotActivity; label: string }> = [
  { key: "title", label: "名称" },
  { key: "category", label: "类型" },
  { key: "travelDate", label: "日期" },
  { key: "startTime", label: "开始时间" },
  { key: "endTime", label: "结束时间" },
  { key: "duration", label: "停留时长" },
  { key: "address", label: "地址" },
  { key: "notes", label: "备注" },
  { key: "status", label: "状态" },
  { key: "isLocked", label: "锁定" },
];

/** 两个版本快照的逐条对比：先按 id 匹配，再按「名称+日期」兜底（恢复后的版本 id 会变） */
export function diffSnapshots(
  before: ItinerarySnapshot,
  after: ItinerarySnapshot
): VersionDiffEntry[] {
  const remaining = [...after.activities];
  const entries: VersionDiffEntry[] = [];

  for (const b of before.activities) {
    let idx = remaining.findIndex((a) => a.id === b.id);
    if (idx < 0) {
      idx = remaining.findIndex(
        (a) => a.title === b.title && a.travelDate === b.travelDate
      );
    }
    if (idx < 0) {
      entries.push({
        type: "removed",
        title: b.title,
        date: b.travelDate,
        changedFields: [],
        before: b,
        after: null,
      });
      continue;
    }
    const a = remaining.splice(idx, 1)[0];
    const changedFields = COMPARE_FIELDS.filter(
      (f) => (b[f.key] ?? null) !== (a[f.key] ?? null)
    ).map((f) => f.label);
    entries.push({
      type: changedFields.length ? "changed" : "unchanged",
      title: a.title,
      date: a.travelDate,
      changedFields,
      before: b,
      after: a,
    });
  }

  for (const a of remaining) {
    entries.push({
      type: "added",
      title: a.title,
      date: a.travelDate,
      changedFields: [],
      before: null,
      after: a,
    });
  }

  return entries.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

/**
 * 恢复历史版本：把快照内容复制成一份新的正式行程，并记为最新版本。
 * 旧版本记录一律保留，绝不覆盖或删除（PRD 5.9）。
 */
export async function restoreVersion(versionId: string) {
  const version = await getVersionDetail(versionId);
  const snap = version.snapshot;

  const travel = await prisma.travel.findUnique({ where: { id: version.travelId } });
  if (!travel) throw Errors.notFound("旅行");

  const result = await runInTx(async (tx) => {
    await tx.itinerary.updateMany({
      where: { travelId: version.travelId, status: "active" },
      data: { status: "archived" },
    });

    const itinerary = await tx.itinerary.create({
      data: {
        travelId: version.travelId,
        name: snap.itinerary.name || `恢复自 v${version.versionNumber}`,
        description: snap.itinerary.description ?? null,
        status: "active",
        planNotes: JSON.stringify(snap.itinerary.planNotes ?? []),
      },
    });

    const resourceIds = new Set(
      (
        await tx.resource.findMany({
          where: { travelId: version.travelId },
          select: { id: true },
        })
      ).map((r: { id: string }) => r.id)
    );

    let order = 0;
    let lastDate = "";
    for (const a of snap.activities) {
      if (a.travelDate !== lastDate) {
        lastDate = a.travelDate;
        order = 0;
      }
      await tx.activity.create({
        data: {
          itineraryId: itinerary.id,
          resourceId: a.resourceId && resourceIds.has(a.resourceId) ? a.resourceId : null,
          title: a.title,
          category: a.category,
          travelDate: a.travelDate,
          startTime: a.startTime,
          endTime: a.endTime,
          duration: a.duration,
          address: a.address,
          notes: a.notes,
          status: a.status,
          isLocked: a.isLocked,
          sortOrder: order,
          reason: a.reason,
          transportSuggestion: a.transportSuggestion,
        },
      });
      order += 100;
    }

    const created = await createSnapshot(
      version.travelId,
      itinerary.id,
      "manual",
      `恢复自 v${version.versionNumber}（${version.changeDescription}）`,
      tx
    );

    return { itineraryId: itinerary.id, version: created };
  });

  return {
    itineraryId: result.itineraryId,
    versionNumber: result.version.versionNumber,
    activityCount: snap.activities.length,
  };
}
