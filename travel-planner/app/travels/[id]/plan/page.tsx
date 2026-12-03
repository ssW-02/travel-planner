"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Sparkles,
  Loader2,
  AlertCircle,
  Info,
  Check,
  X,
  Lock,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import {
  Badge,
  Button,
  Card,
  Empty,
  SectionTitle,
  Spinner,
  Textarea,
} from "@/components/ui";
import { categoryLabel } from "@/lib/constants";
import { cn, formatDateCN, weekdayCN } from "@/lib/utils";
import type { DiffPreview, OverviewData, ResourceItem } from "@/lib/types";

type GenerateResponse = {
  taskId: string;
  proposals: Array<{
    name: string;
    description: string | null;
    days: Array<{ date: string; theme: string | null; activities: Array<Record<string, unknown>> }>;
    pending_questions: string[];
    not_scheduled: Array<{ title: string; reason: string }>;
  }>;
  warnings: string[];
  dates: string[];
  hasActiveItinerary: boolean;
};

const DIFF_LABEL: Record<string, { label: string; tone: "ok" | "danger" | "warn" | "accent" | "muted" }> = {
  added: { label: "新增", tone: "ok" },
  removed: { label: "删除", tone: "danger" },
  time_changed: { label: "时间变化", tone: "warn" },
  content_changed: { label: "内容变化", tone: "accent" },
  unchanged: { label: "保留", tone: "muted" },
};

/** 按已等待时长给出阶段提示，让等待过程有反馈 */
function waitingStage(seconds: number): string {
  if (seconds < 6) return "正在读取想去资源与已订交通住宿…";
  if (seconds < 20) return "正在编排每日行程…";
  if (seconds < 45) return "正在校验日期覆盖与时间冲突…";
  return "模型响应较慢，仍在生成，请再等一会儿…";
}

export default function PlanPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [instruction, setInstruction] = useState("");

  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [preview, setPreview] = useState<DiffPreview | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [applying, setApplying] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  // 生成期间显示已等待秒数：模型慢的时候，静止的按钮看起来像卡死
  useEffect(() => {
    if (!generating) return;
    setElapsed(0);
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [generating]);

  async function loadBase() {
    try {
      const [ov, rs] = await Promise.all([
        api.get<OverviewData>(`/api/travels/${params.id}/overview`),
        api.get<ResourceItem[]>(`/api/travels/${params.id}/resources?status=want`),
      ]);
      setOverview(ov);
      setResources(rs);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
    }
  }

  useEffect(() => {
    void loadBase();
  }, [params.id]);

  async function generate() {
    setGenerating(true);
    setResult(null);
    setPreview(null);
    try {
      const res = await api.post<GenerateResponse>(`/api/travels/${params.id}/plan`, {
        instruction: instruction.trim() || undefined,
      });
      setResult(res);
      setActiveIndex(0);
      toast.success(`已生成 ${res.proposals.length} 套方案`);
      await loadPreview(res.taskId, 0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "生成失败，请稍后重试");
    } finally {
      setGenerating(false);
    }
  }

  async function loadPreview(taskId: string, index: number) {
    setLoadingDiff(true);
    try {
      const p = await api.get<DiffPreview>(`/api/tasks/${taskId}/diff?proposalIndex=${index}`);
      setPreview(p);
      setAccepted(new Set(p.defaultAccepted));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "读取差异失败");
    } finally {
      setLoadingDiff(false);
    }
  }

  async function apply() {
    if (!result || !preview) return;
    setApplying(true);
    try {
      const res = await api.post<{ created: boolean; applied: number; skippedLocked: number }>(
        `/api/tasks/${result.taskId}/apply`,
        {
          proposalIndex: activeIndex,
          acceptedChangeIds: [...accepted],
        }
      );
      if (res.created) {
        toast.success("已生成正式行程");
      } else {
        toast.success(`已应用 ${res.applied} 项变化`);
      }
      if (res.skippedLocked > 0) {
        toast.message(`${res.skippedLocked} 个项目因锁定未改动`);
      }
      router.push(`/travels/${params.id}/itinerary`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "应用失败");
    } finally {
      setApplying(false);
    }
  }

  async function discard() {
    if (!result) return;
    try {
      await api.post(`/api/tasks/${result.taskId}/discard`);
      setResult(null);
      setPreview(null);
      toast.success("已放弃本次更新，行程保持不变");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "操作失败");
    }
  }

  function toggle(changeId: string) {
    setAccepted((s) => {
      const next = new Set(s);
      if (next.has(changeId)) next.delete(changeId);
      else next.add(changeId);
      return next;
    });
  }

  const pendingQuestions = preview?.proposal.pending_questions ?? [];
  const notScheduled = preview?.proposal.not_scheduled ?? [];

  const selectedCount = useMemo(() => {
    if (!preview) return 0;
    return preview.diff.entries.filter((e) => accepted.has(e.changeId) && !e.blocked).length;
  }, [preview, accepted]);

  return (
    <div>
      <SectionTitle
        title="AI 行程规划"
        desc="AI 会读取旅行信息、标记为想去的资源，以及已确认的交通住宿，生成可编辑的行程方案。方案不会直接覆盖现有行程。"
      />

      <Card className="mb-5 p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_260px]">
          <div>
            <div className="mb-2 text-[14px] font-medium">生成条件</div>
            <div className="space-y-1 text-[14px] text-muted">
              <div>
                旅行：{overview?.travel.name ?? "…"} · {overview?.travel.destination ?? ""}
              </div>
              <div>
                日期：{overview ? `${overview.travel.startDate} → ${overview.travel.endDate}` : ""}（
                {overview?.stats.totalDays ?? 0} 天）
              </div>
              <div>
                偏好：
                {overview?.travel.preferences.length
                  ? overview.travel.preferences.join("、")
                  : "未设置"}
                {" · 节奏："}
                {overview?.travel.travelPace ?? "未设置"}
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <Badge tone="accent">想去 {resources.length} 个</Badge>
                {overview?.hasActiveItinerary ? (
                  <Badge tone="ok">已有正式行程</Badge>
                ) : (
                  <Badge tone="muted">尚未生成行程</Badge>
                )}
              </div>
            </div>
          </div>
          <div>
            <div className="mb-2 text-[14px] font-medium">
              额外要求<span className="ml-1 font-normal text-muted">（可选）</span>
            </div>
            <Textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="例如：第三天想留半天休息、不想安排太早的行程"
              className="min-h-[76px] text-[14px]"
            />
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
          <p className="text-[13px] text-muted">
            {overview?.hasActiveItinerary
              ? "当前已有正式行程。生成后会先展示新旧差异，由你逐条决定是否应用。"
              : "首次生成会直接创建正式行程草稿，之后可以随时手动编辑。"}
          </p>
          <Button variant="primary" onClick={generate} loading={generating}>
            {generating ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                正在生成…
              </>
            ) : (
              <>
                <Sparkles size={14} />
                {result ? "重新生成方案" : "生成行程方案"}
              </>
            )}
          </Button>
        </div>

        {generating ? (
          <div className="mt-3 rounded-lg bg-accentSoft px-3 py-2.5 text-[14px] text-accent">
            <div className="flex items-center justify-between">
              <span>{waitingStage(elapsed)}</span>
              <span className="tabular-nums">已等待 {elapsed} 秒</span>
            </div>
            <div className="mt-1 text-[13px] text-[#3f7f66]">
              正在为全部 {overview?.stats.totalDays ?? 0} 天编排行程，请不要关闭页面。
            </div>
          </div>
        ) : null}
      </Card>

      {!result && !generating ? (
        <Empty
          title="还没有生成方案"
          description={
            resources.length === 0
              ? "建议先在资源库里标记一些「想去」的资源，AI 才有内容可以安排。"
              : "点击「生成行程方案」，AI 会根据你的偏好和想去资源安排每日行程。"
          }
        />
      ) : null}

      {result ? (
        <>
          {result.warnings.length > 0 ? (
            <div className="mb-4 rounded-xl border border-[#ecd8b4] bg-warnSoft px-4 py-3">
              <div className="mb-1 flex items-center gap-1.5 text-[14px] font-medium text-warn">
                <AlertCircle size={13} />
                生成时发现的问题
              </div>
              <ul className="space-y-0.5 text-[13px] leading-5 text-warn">
                {result.warnings.map((w, i) => (
                  <li key={i}>· {w}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[18px] font-semibold">方案对比</h3>
            <Button size="sm" variant="ghost" onClick={generate}>
              <RefreshCw size={12} />
              重新生成
            </Button>
          </div>

          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {result.proposals.map((p, i) => (
              <Card
                key={i}
                onClick={() => {
                  setActiveIndex(i);
                  void loadPreview(result.taskId, i);
                }}
                className={cn(
                  "cursor-pointer p-4 transition",
                  activeIndex === i ? "border-[#8fc4ab] ring-2 ring-[#e8f3ec]" : "hover:border-[#d3d8d1]"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[16px] font-medium">{p.name}</div>
                  {activeIndex === i ? <Badge tone="accent">当前查看</Badge> : null}
                </div>
                <p className="mt-1 line-clamp-2 text-[14px] leading-5 text-muted">
                  {p.description ?? "无方案说明"}
                </p>
                <div className="mt-2 flex items-center gap-3 text-[13px] text-muted">
                  <span>{p.days.length} 天安排</span>
                  <span>
                    {p.days.reduce((n, d) => n + d.activities.length, 0)} 个项目
                  </span>
                  {p.pending_questions.length > 0 ? (
                    <span className="text-warn">{p.pending_questions.length} 项待确认</span>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div className="text-[15px] font-medium">
                  {result.hasActiveItinerary ? "新旧行程差异" : "方案预览"}
                </div>
                {preview ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {Object.entries(preview.diff.summary)
                      .filter(([k, v]) => v > 0 && k !== "unchanged")
                      .map(([k, v]) => (
                        <Badge key={k} tone={DIFF_LABEL[k]?.tone ?? "muted"}>
                          {DIFF_LABEL[k]?.label ?? k} {v}
                        </Badge>
                      ))}
                  </div>
                ) : null}
              </div>

              {loadingDiff ? (
                <Spinner label="正在计算差异…" />
              ) : preview ? (
                <div className="max-h-[560px] overflow-y-auto scroll-thin">
                  {preview.diff.byDate.map((group) => (
                    <div key={group.date}>
                      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-[#fafaf6] px-4 py-1.5 text-[13px] font-medium text-muted">
                        {formatDateCN(group.date)}
                        <span className="text-[#b6bcb3]">{weekdayCN(group.date)}</span>
                      </div>
                      {group.entries.length === 0 ? (
                        <div className="px-4 py-3 text-[13px] text-[#9aa199]">这天没有安排</div>
                      ) : (
                        group.entries.map((e) => {
                          const meta = DIFF_LABEL[e.type];
                          const checked = accepted.has(e.changeId);
                          return (
                            <div
                              key={e.changeId}
                              className={cn(
                                "flex items-start gap-2.5 border-b border-line/60 px-4 py-2.5 last:border-0",
                                e.blocked ? "bg-[#fcfcf9]" : "",
                                e.type === "unchanged" ? "opacity-60" : ""
                              )}
                            >
                              {e.type === "unchanged" ? (
                                <span className="mt-1 h-3.5 w-3.5 shrink-0 text-center text-[13px] text-[#b6bcb3]">
                                  –
                                </span>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={e.blocked}
                                  onChange={() => toggle(e.changeId)}
                                  className="mt-1 h-3.5 w-3.5 shrink-0 accent-[#14664b] disabled:opacity-40"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone={meta.tone}>{meta.label}</Badge>
                                  <span className="text-[15px]">
                                    {e.after?.title ?? e.before?.title}
                                  </span>
                                  {e.locked ? (
                                    <span className="inline-flex items-center gap-0.5 text-[13px] text-warn">
                                      <Lock size={9} />
                                      已锁定
                                    </span>
                                  ) : null}
                                  <span className="text-[13px] text-muted">
                                    {e.after?.start_time ?? e.before?.startTime ?? "未定时间"}
                                    {(e.after?.end_time ?? e.before?.endTime)
                                      ? ` - ${e.after?.end_time ?? e.before?.endTime}`
                                      : ""}
                                  </span>
                                  <span className="text-[13px] text-[#9aa199]">
                                    {categoryLabel(e.after?.category ?? e.before?.category ?? "other")}
                                  </span>
                                </div>

                                {e.before && e.after && e.before.title !== e.after.title ? (
                                  <div className="mt-1 text-[13px] text-muted">
                                    {e.before.title} → {e.after.title}
                                  </div>
                                ) : null}
                                {e.before && e.after && e.before.startTime !== e.after.start_time ? (
                                  <div className="mt-1 text-[13px] text-muted">
                                    {e.before.startTime ?? "未定"} → {e.after.start_time ?? "未定"}
                                    {e.before.travelDate !== e.date
                                      ? `（从 ${formatDateCN(e.before.travelDate)} 移来）`
                                      : ""}
                                  </div>
                                ) : null}
                                {e.changedFields.length > 0 ? (
                                  <div className="mt-1 text-[13px] text-warn">
                                    变化：{e.changedFields.join("、")}
                                  </div>
                                ) : null}
                                {e.blocked && e.blockedReason ? (
                                  <div className="mt-1 flex items-start gap-1 text-[13px] text-warn">
                                    <AlertCircle size={11} className="mt-0.5 shrink-0" />
                                    {e.blockedReason}
                                  </div>
                                ) : null}
                                {e.after?.reason ? (
                                  <div className="mt-1 text-[13px] leading-5 text-[#6c736c]">
                                    {e.after.reason}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <Spinner label="正在准备方案…" />
              )}

              <div className="flex items-center justify-between gap-3 border-t border-line bg-white px-4 py-3">
                <div className="text-[13px] text-muted">
                  {preview?.hasActiveItinerary
                    ? `已选 ${selectedCount} 项变化 · 锁定的项目不会被修改`
                    : "采用后将生成正式行程草稿，之后仍可自由编辑"}
                </div>
                <div className="flex gap-2">
                  <Button onClick={discard}>
                    <X size={13} />
                    {preview?.hasActiveItinerary ? "放弃更新" : "放弃方案"}
                  </Button>
                  <Button
                    variant="primary"
                    onClick={apply}
                    loading={applying}
                    disabled={preview?.hasActiveItinerary && selectedCount === 0}
                  >
                    <Check size={13} />
                    {preview?.hasActiveItinerary ? "应用选中变化" : "采用这个方案"}
                  </Button>
                </div>
              </div>
            </Card>

            <div className="space-y-3">
              {pendingQuestions.length > 0 ? (
                <Card className="p-4">
                  <div className="mb-2 flex items-center gap-1.5 text-[14px] font-medium">
                    <Info size={12} className="text-warn" />
                    待确认事项
                  </div>
                  <ul className="space-y-1.5 text-[13px] leading-5 text-muted">
                    {pendingQuestions.map((q, i) => (
                      <li key={i} className="flex gap-1.5">
                        <span className="text-[#b6bcb3]">·</span>
                        {q}
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}

              {notScheduled.length > 0 ? (
                <Card className="p-4">
                  <div className="mb-2 text-[14px] font-medium">未安排的资源</div>
                  <ul className="space-y-1.5 text-[13px] leading-5 text-muted">
                    {notScheduled.map((n, i) => (
                      <li key={i}>
                        <span className="text-ink">{n.title}</span>：{n.reason}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 border-t border-line pt-2 text-[13px] text-[#9aa199]">
                    AI 不会强行安排全部资源。被跳过的通常是动线或节奏上不合适的。
                  </p>
                </Card>
              ) : null}

              <Card className="p-4">
                <div className="text-[14px] font-medium">应用后会怎样</div>
                <ul className="mt-2 space-y-1.5 text-[13px] leading-5 text-muted">
                  <li>· 先保存一份版本快照，再写入正式行程</li>
                  <li>· 你未勾选的变化不会生效</li>
                  <li>· 锁定的项目始终保持原样</li>
                  <li>· 之后可以随时回到这个页面重新生成</li>
                </ul>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 px-0"
                  onClick={() => router.push(`/travels/${params.id}/itinerary`)}
                >
                  先去查看当前行程
                  <ArrowRight size={12} />
                </Button>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
