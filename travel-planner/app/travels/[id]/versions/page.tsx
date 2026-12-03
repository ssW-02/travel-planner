"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { History, RotateCcw, GitCompare, Eye, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { cn, formatDateCN } from "@/lib/utils";
import type { VersionItem } from "@/lib/types";

type SnapshotDetail = {
  id: string;
  versionNumber: number;
  changeDescription: string;
  changeType: string;
  createdAt: string;
  snapshot: {
    travel: { name: string; startDate: string; endDate: string };
    itinerary: { name: string; description: string | null; planNotes: string[] };
    activities: Array<{
      id: string;
      title: string;
      travelDate: string;
      startTime: string | null;
      endTime: string | null;
      category: string;
      status: string;
      isLocked: boolean;
    }>;
    capturedAt: string;
  };
};

type CompareResult = {
  a: { versionNumber: number };
  b: { versionNumber: number };
  entries: Array<{
    type: "added" | "removed" | "changed" | "unchanged";
    title: string;
    date: string;
    changedFields: string[];
  }>;
};

const TYPE_LABEL: Record<string, string> = {
  initial: "首次生成",
  ai_regenerate: "AI 重新生成",
  apply_diff: "应用调整",
  base_info: "基础信息变更",
  manual: "手动操作",
};

/** 快照时间：统一成中文日期 + 24 小时制，避免出现 2026/12/2 这类混用分隔符 */
function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 快照里的行程范围是 "2026-04-01 → 2026-04-05"，展示时跟其他页保持一致 */
function formatRange(range: string): string {
  const [start, end] = range.split(/[→~～—–]/).map((s) => s.trim());
  if (!start || !end) return range;
  return `${formatDateCN(start)} → ${formatDateCN(end)}`;
}

const TYPE_TONE: Record<string, "accent" | "ok" | "warn" | "muted"> = {
  initial: "ok",
  ai_regenerate: "accent",
  apply_diff: "accent",
  base_info: "warn",
  manual: "muted",
};

export default function VersionsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<SnapshotDetail | null>(null);
  const [compare, setCompare] = useState<CompareResult | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<VersionItem | null>(null);
  const [creating, setCreating] = useState(false);

  async function load() {
    try {
      setVersions(await api.get<VersionItem[]>(`/api/travels/${params.id}/versions`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
      setVersions([]);
    }
  }

  useEffect(() => {
    void load();
  }, [params.id]);

  async function viewDetail(v: VersionItem) {
    try {
      setDetail(await api.get<SnapshotDetail>(`/api/versions/${v.id}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "读取失败");
    }
  }

  async function doCompare() {
    if (selected.length !== 2) return;
    try {
      const [a, b] = selected;
      setCompare(await api.get<CompareResult>(`/api/versions/compare?a=${a}&b=${b}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "对比失败");
    }
  }

  async function restore() {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      const res = await api.post<{ versionNumber: number; activityCount: number }>(
        `/api/versions/${pendingRestore.id}/restore`
      );
      toast.success(`已恢复为 v${res.versionNumber}，原版本记录全部保留`);
      setPendingRestore(null);
      setSelected([]);
      await load();
      router.push(`/travels/${params.id}/itinerary`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "恢复失败");
    } finally {
      setRestoring(false);
    }
  }

  async function createManualVersion() {
    setCreating(true);
    try {
      const list = await api.get<Array<{ id: string; status: string }>>(
        `/api/travels/${params.id}/itineraries`
      );
      const active = list.find((x) => x.status === "active");
      if (!active) {
        toast.error("当前没有正式行程，无法创建版本");
        return;
      }
      await api.post(`/api/travels/${params.id}/versions`, { itineraryId: active.id });
      toast.success("已创建当前版本快照");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "创建失败");
    } finally {
      setCreating(false);
    }
  }

  if (!versions) return <Spinner label="正在读取历史版本…" />;

  return (
    <div>
      <PageHeader
        eyebrow="版本"
        title="历史版本"
        description="重要操作前会自动保存快照。恢复历史版本不会删除任何旧记录，而是复制成一个新版本。"
        actions={
          <div className="flex gap-2">
            <Button onClick={createManualVersion} loading={creating}>
              <Plus size={13} />
              创建当前版本
            </Button>
            <Button
              variant="primary"
              disabled={selected.length !== 2}
              onClick={doCompare}
            >
              <GitCompare size={13} />
              对比选中（{selected.length}/2）
            </Button>
          </div>
        }
      />

      {versions.length === 0 ? (
        <Empty
          title="还没有历史版本"
          description="首次生成正式行程时会自动创建第一个版本。之后每次应用 AI 调整也会自动存档。"
        />
      ) : (
        <div className="space-y-2">
          {versions.map((v) => {
            const checked = selected.includes(v.id);
            return (
              <Card
                key={v.id}
                className={cn("flex items-center gap-3 p-4", checked ? "border-accent" : "")}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setSelected((s) =>
                      s.includes(v.id)
                        ? s.filter((x) => x !== v.id)
                        : s.length >= 2
                          ? [s[1], v.id]
                          : [...s, v.id]
                    )
                  }
                  className="h-3.5 w-3.5 accent-accent"
                />
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surfaceAlt text-small font-medium text-muted">
                  v{v.versionNumber}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-body">{v.changeDescription}</span>
                    <Badge tone={TYPE_TONE[v.changeType] ?? "muted"}>
                      {TYPE_LABEL[v.changeType] ?? v.changeType}
                    </Badge>
                    {!v.readable ? <Badge tone="danger">快照损坏</Badge> : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-small text-muted">
                    <span>{formatStamp(v.createdAt)}</span>
                    <span>{v.activityCount} 个项目</span>
                    {v.travelRange ? <span>{formatRange(v.travelRange)}</span> : null}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" onClick={() => viewDetail(v)}>
                    <Eye size={12} />
                    查看
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPendingRestore(v)}>
                    <RotateCcw size={12} />
                    恢复
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {detail ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4">
          <div className="fade-up max-h-[80vh] w-full max-w-[720px] overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <div className="text-body font-medium">
                  v{detail.versionNumber} · {detail.changeDescription}
                </div>
                <div className="text-small text-muted">
                  快照时间 {new Date(detail.snapshot.capturedAt).toLocaleString("zh-CN")}
                </div>
              </div>
              <Button onClick={() => setDetail(null)}>关闭</Button>
            </div>
            <div className="max-h-[64vh] overflow-y-auto scroll-thin px-4 py-4">
              {detail.snapshot.itinerary.planNotes.length > 0 ? (
                <div className="mb-3 rounded-sm bg-warnSoft px-3 py-2 text-small text-warn">
                  {detail.snapshot.itinerary.planNotes.map((n, i) => (
                    <div key={i}>· {n}</div>
                  ))}
                </div>
              ) : null}
              {Array.from(new Set(detail.snapshot.activities.map((a) => a.travelDate))).map(
                (date) => (
                  <div key={date} className="mb-3">
                    <div className="mb-1 text-small font-medium text-muted">
                      {formatDateCN(date)}
                    </div>
                    <div className="space-y-1">
                      {detail.snapshot.activities
                        .filter((a) => a.travelDate === date)
                        .map((a) => (
                          <div
                            key={a.id}
                            className="flex items-center gap-2 rounded-sm bg-surfaceAlt px-2 py-2 text-small"
                          >
                            <span className="w-[80px] shrink-0 text-small tabular-nums text-muted">
                              {a.startTime ?? "—"}
                              {a.endTime ? `-${a.endTime}` : ""}
                            </span>
                            <span className="truncate">{a.title}</span>
                            {a.isLocked ? (
                              <span className="text-small text-warn">已锁定</span>
                            ) : null}
                          </div>
                        ))}
                    </div>
                  </div>
                )
              )}
              {detail.snapshot.activities.length === 0 ? (
                <div className="text-small text-muted">这个版本没有行程项目。</div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {compare ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4">
          <div className="fade-up max-h-[80vh] w-full max-w-[680px] overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="text-body font-medium">
                版本对比：v{compare.a.versionNumber} → v{compare.b.versionNumber}
              </div>
              <Button onClick={() => setCompare(null)}>关闭</Button>
            </div>
            <div className="max-h-[64vh] overflow-y-auto scroll-thin px-4 py-4">
              {compare.entries
                .filter((e) => e.type !== "unchanged")
                .map((e, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 border-b border-line/60 py-2 last:border-0"
                  >
                    <Badge
                      tone={
                        e.type === "added" ? "ok" : e.type === "removed" ? "danger" : "warn"
                      }
                    >
                      {e.type === "added" ? "新增" : e.type === "removed" ? "删除" : "变化"}
                    </Badge>
                    <div className="min-w-0">
                      <div className="text-small">{e.title}</div>
                      <div className="text-small text-muted">
                        {formatDateCN(e.date)}
                        {e.changedFields.length > 0 ? ` · ${e.changedFields.join("、")}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              {compare.entries.filter((e) => e.type !== "unchanged").length === 0 ? (
                <div className="py-6 text-center text-small text-muted">
                  这两个版本的行程内容一致。
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={!!pendingRestore}
        onClose={() => setPendingRestore(null)}
        onConfirm={restore}
        loading={restoring}
        confirmText="恢复这个版本"
        title={`恢复 v${pendingRestore?.versionNumber ?? ""}？`}
        description="系统会把该版本的内容复制成一份新的正式行程，并记为最新版本。现有的历史版本会全部保留，不会被删除或覆盖。"
      />
    </div>
  );
}
