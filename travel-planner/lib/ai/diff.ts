// 新旧行程差异计算（PRD 5.5）
// 关键设计：AI 对「保留下来的旧项目」必须回传 existing_activity_id，
// 因此匹配是精确的，不依赖名称模糊匹配。

import type { ProposedActivity } from "@/lib/ai/schemas";

export type ActivitySnapshot = {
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
  transportSuggestion?: string | null;
  reason?: string | null;
};

export type ProposedWithDate = ProposedActivity & { date: string };

export type DiffType = "added" | "removed" | "time_changed" | "content_changed" | "unchanged";

export type DiffEntry = {
  changeId: string;
  type: DiffType;
  date: string;
  before: ActivitySnapshot | null;
  after: ProposedWithDate | null;
  locked: boolean;
  blocked: boolean;
  blockedReason: string | null;
  changedFields: string[];
};

export type DiffSummary = {
  added: number;
  removed: number;
  time_changed: number;
  content_changed: number;
  unchanged: number;
};

export type DiffResult = {
  entries: DiffEntry[];
  summary: DiffSummary;
  blockedCount: number;
  hasChanges: boolean;
  /** 按日期分组，供差异页渲染 */
  byDate: Array<{ date: string; entries: DiffEntry[] }>;
};

const FIELD_LABELS: Record<string, string> = {
  title: "名称",
  category: "类型",
  address: "地址",
  duration: "停留时长",
  notes: "备注",
  resourceId: "关联资源",
  transportSuggestion: "交通建议",
  reason: "推荐理由",
};

/**
 * status 与 sortOrder 不参与差异比较：
 * - status 由用户维护（确认/完成），AI 不应把用户已确认的项目改回待确认
 * - sortOrder 由同日时间顺序体现
 * - notes 是用户手写字段，AI 输出里没有对应项，也不应被清空
 */
function compareContent(before: ActivitySnapshot, after: ProposedWithDate): string[] {
  const changed: string[] = [];
  const text = (v: string | null | undefined) => (v == null || v === "" ? null : v);

  if (before.title !== after.title) changed.push("title");
  if (before.category !== after.category) changed.push("category");
  if (text(before.address) !== text(after.address)) changed.push("address");
  if ((before.duration ?? null) !== (after.duration_min ?? null)) changed.push("duration");
  if (text(before.resourceId) !== text(after.resource_id)) changed.push("resourceId");
  if (text(before.transportSuggestion) !== text(after.transport_suggestion))
    changed.push("transportSuggestion");
  if (text(before.reason) !== text(after.reason)) changed.push("reason");
  return changed;
}

function compareTime(before: ActivitySnapshot, after: ProposedWithDate): boolean {
  return (
    before.travelDate !== after.date ||
    (before.startTime ?? null) !== (after.start_time ?? null) ||
    (before.endTime ?? null) !== (after.end_time ?? null)
  );
}

export function computeDiff(
  current: ActivitySnapshot[],
  proposed: ProposedWithDate[]
): DiffResult {
  const byId = new Map(current.map((a) => [a.id, a]));
  const matched = new Set<string>();
  const entries: DiffEntry[] = [];

  proposed.forEach((p, index) => {
    const existingId = p.existing_activity_id ?? null;
    const before = existingId ? byId.get(existingId) ?? null : null;

    if (before) {
      matched.add(before.id);
      const timeChanged = compareTime(before, p);
      const changedFields = compareContent(before, p);

      let type: DiffType = "unchanged";
      if (timeChanged) type = "time_changed";
      else if (changedFields.length > 0) type = "content_changed";

      const locked = before.isLocked;
      const blocked = locked && type !== "unchanged";
      if (timeChanged) changedFields.unshift("time");

      entries.push({
        changeId: `act:${before.id}`,
        type,
        date: p.date,
        before,
        after: p,
        locked,
        blocked,
        blockedReason: blocked
          ? "该项目已锁定，AI 的修改不会自动应用。如需调整请先手动解锁。"
          : null,
        changedFields: changedFields.map((f) => FIELD_LABELS[f] ?? (f === "time" ? "日期或时间" : f)),
      });
    } else {
      entries.push({
        changeId: `new:${p.date}:${index}`,
        type: "added",
        date: p.date,
        before: null,
        after: p,
        locked: false,
        blocked: false,
        blockedReason: null,
        changedFields: [],
      });
    }
  });

  for (const before of current) {
    if (matched.has(before.id)) continue;
    entries.push({
      changeId: `act:${before.id}`,
      type: "removed",
      date: before.travelDate,
      before,
      after: null,
      locked: before.isLocked,
      blocked: before.isLocked,
      blockedReason: before.isLocked
        ? "该项目已锁定，AI 认为可以删除，但系统不会自动移除。"
        : null,
      changedFields: [],
    });
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const at = a.before?.startTime ?? a.after?.start_time ?? "";
    const bt = b.before?.startTime ?? b.after?.start_time ?? "";
    if (at !== bt) return at < bt ? -1 : 1;
    return 0;
  });

  const summary: DiffSummary = {
    added: 0,
    removed: 0,
    time_changed: 0,
    content_changed: 0,
    unchanged: 0,
  };
  for (const e of entries) summary[e.type] += 1;

  const byDateMap = new Map<string, DiffEntry[]>();
  for (const e of entries) {
    const list = byDateMap.get(e.date) ?? [];
    list.push(e);
    byDateMap.set(e.date, list);
  }

  return {
    entries,
    summary,
    blockedCount: entries.filter((e) => e.blocked).length,
    hasChanges: entries.some((e) => e.type !== "unchanged"),
    byDate: [...byDateMap.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([date, items]) => ({ date, entries: items })),
  };
}

/** 把 AI 的方案展开成带日期的扁平项目列表，并强制日期属于方案中的天 */
export function flattenProposal(
  days: Array<{ date: string; activities: ProposedActivity[] }>
): ProposedWithDate[] {
  return days.flatMap((d) => d.activities.map((a) => ({ ...a, date: d.date })));
}

/** 默认勾选策略：新增/变化默认勾选；删除默认不勾（风险最高）；锁定项禁用 */
export function defaultAcceptedIds(diff: DiffResult): string[] {
  return diff.entries
    .filter((e) => !e.blocked && (e.type === "added" || e.type === "time_changed" || e.type === "content_changed"))
    .map((e) => e.changeId);
}
