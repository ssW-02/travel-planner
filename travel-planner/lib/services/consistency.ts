// 数据一致性巡检（PRD 9.2 / 开发计划 8.5）
//
// 本地 SQLite + 直接改库 + AI 异步回写，这三种情况叠加后，
// 少量「结构上不该存在」的数据是必然会出现的。巡检不修数据，只找出来并给出修复建议，
// 由用户决定怎么处理——自动修复在这里比不修更危险。

import { prisma } from "@/lib/db";

export type IssueSeverity = "error" | "warning";

export type ConsistencyIssue = {
  code: string;
  severity: IssueSeverity;
  /** 面向用户的说明：说清哪条数据、坏在哪 */
  message: string;
  /** 可定位到具体记录的 id，便于排查 */
  entityId: string;
  /** 修复建议 */
  hint: string;
};

export type ConsistencyReport = {
  ok: boolean;
  checkedAt: string;
  /** 各类问题的数量，便于快速扫一眼 */
  counts: Record<string, number>;
  issues: ConsistencyIssue[];
};

type Row = Record<string, unknown>;

const str = (v: unknown) => (v == null ? "" : String(v));

/** activity 指向了不存在的行程 */
async function checkOrphanActivities(): Promise<ConsistencyIssue[]> {
  const rows = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT a.id AS id, a.title AS title, a.itineraryId AS itineraryId
       FROM "Activity" a
       LEFT JOIN "Itinerary" i ON i.id = a.itineraryId
      WHERE i.id IS NULL`
  );
  return rows.map((r) => ({
    code: "orphan_activity",
    severity: "error",
    entityId: str(r.id),
    message: `行程项目「${str(r.title)}」挂在一个已不存在的行程下`,
    hint: "该记录不会出现在任何页面上。确认无用后可删除，或重新归属到一个行程。",
  }));
}

/** 资料与资源的关联指向了不存在的记录 */
async function checkDanglingResourceLinks(): Promise<ConsistencyIssue[]> {
  const rows = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT rs.id AS id, rs.resourceId AS resourceId, rs.sourceId AS sourceId
       FROM "ResourceSource" rs
       LEFT JOIN "Resource" r ON r.id = rs.resourceId
       LEFT JOIN "Source" s ON s.id = rs.sourceId
      WHERE r.id IS NULL OR s.id IS NULL`
  );
  return rows.map((r) => ({
    code: "dangling_resource_link",
    severity: "error",
    entityId: str(r.id),
    message: `资料与资源的关联存在断链（资源 ${str(r.resourceId)} / 资料 ${str(r.sourceId)}）`,
    hint: "关联本身是多余数据，可直接删除该关联记录。",
  }));
}

/** 同一趟旅行存在多个进行中的行程 */
async function checkMultipleActiveItineraries(): Promise<ConsistencyIssue[]> {
  const rows = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT travelId, COUNT(*) AS cnt
       FROM "Itinerary"
      WHERE status = 'active'
      GROUP BY travelId
     HAVING COUNT(*) > 1`
  );
  return rows.map((r) => ({
    code: "multiple_active_itineraries",
    severity: "error",
    entityId: str(r.travelId),
    message: `同一趟旅行有 ${str(r.cnt)} 个「进行中」行程，页面只会显示其中一个`,
    hint: "保留你要用的那一个，其余在行程列表里切换为草稿或归档。",
  }));
}

/**
 * 快照是否可读：必须能解析成对象，且具备 travel / itinerary / activities 三段。
 * 这里刻意跟 buildSnapshot 的实际结构对齐——早前按 days 判断，
 * 把所有健康快照都误报成「已损坏」。
 */
export function isSnapshotReadable(raw: string | null | undefined): boolean {
  if (!raw) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const snap = parsed as {
    travel?: { id?: unknown };
    itinerary?: { id?: unknown };
    activities?: unknown;
  };
  const hasTravel = !!snap.travel && typeof snap.travel === "object" && typeof snap.travel.id === "string";
  const hasItinerary =
    !!snap.itinerary && typeof snap.itinerary === "object" && typeof snap.itinerary.id === "string";
  return hasTravel && hasItinerary && Array.isArray(snap.activities);
}

/** 版本快照无法解析 */
async function checkUnparseableVersions(): Promise<ConsistencyIssue[]> {
  const versions = await prisma.planVersion.findMany({
    select: { id: true, versionNumber: true, travelId: true, snapshotData: true },
  });
  const issues: ConsistencyIssue[] = [];
  for (const v of versions) {
    if (!isSnapshotReadable(v.snapshotData)) {
      issues.push({
        code: "unparseable_version",
        severity: "error",
        entityId: v.id,
        message: `版本 v${v.versionNumber} 的快照已损坏，无法查看或恢复`,
        hint: "该版本不可用，可在历史版本列表中删除，避免误点恢复。",
      });
    }
  }
  return issues;
}

/** 项目日期落在旅行区间之外 */
async function checkActivitiesOutOfRange(): Promise<ConsistencyIssue[]> {
  const rows = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT a.id AS id, a.title AS title, a.travelDate AS travelDate,
            t.startDate AS startDate, t.endDate AS endDate
       FROM "Activity" a
       JOIN "Itinerary" i ON i.id = a.itineraryId
       JOIN "Travel" t ON t.id = i.travelId
      WHERE a.travelDate < t.startDate OR a.travelDate > t.endDate`
  );
  return rows.map((r) => ({
    code: "activity_out_of_range",
    severity: "warning",
    entityId: str(r.id),
    message: `项目「${str(r.title)}」的日期 ${str(r.travelDate)} 不在旅行区间 ${str(
      r.startDate
    )} ~ ${str(r.endDate)} 内，页面上看不到`,
    hint: "把它的日期改回旅行区间，或确认后删除。通常是改了旅行日期但没有同步行程造成的。",
  }));
}

/** 资源没有任何资料来源，也没有进入行程 */
async function checkUnusedResources(): Promise<ConsistencyIssue[]> {
  const rows = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT r.id AS id, r.name AS name
       FROM "Resource" r
       LEFT JOIN "ResourceSource" rs ON rs.resourceId = r.id
       LEFT JOIN "Activity" a ON a.resourceId = r.id
      WHERE rs.id IS NULL AND a.id IS NULL AND r.userStatus = 'want'`
  );
  return rows.map((r) => ({
    code: "unused_resource",
    severity: "warning",
    entityId: str(r.id),
    message: `资源「${str(r.name)}」没有来源记录，也没排进行程`,
    hint: "如果它是手动添加的可以忽略；如果是导入产生，说明来源关联丢失了。",
  }));
}

/** 执行全部检查。不抛异常——巡检本身不应该因为一条坏数据而中断。 */
export async function checkConsistency(): Promise<ConsistencyReport> {
  const groups = await Promise.all([
    checkOrphanActivities(),
    checkDanglingResourceLinks(),
    checkMultipleActiveItineraries(),
    checkUnparseableVersions(),
    checkActivitiesOutOfRange(),
    checkUnusedResources(),
  ]);

  const issues = groups.flat();
  const counts: Record<string, number> = {};
  for (const issue of issues) {
    counts[issue.code] = (counts[issue.code] ?? 0) + 1;
  }

  return {
    ok: issues.every((i) => i.severity !== "error"),
    checkedAt: new Date().toISOString(),
    counts,
    issues,
  };
}

export const ISSUE_LABELS: Record<string, string> = {
  orphan_activity: "孤立行程项目",
  dangling_resource_link: "资料资源关联断链",
  multiple_active_itineraries: "重复的进行中行程",
  unparseable_version: "版本快照损坏",
  activity_out_of_range: "项目日期越界",
  unused_resource: "无来源且未排入行程的资源",
};
