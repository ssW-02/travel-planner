"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Inbox,
  Library,
  Star,
  CalendarCheck,
  ArrowRight,
  AlertCircle,
  Sparkles,
  MapPin,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { Badge, Card, PageHeader, Progress, SectionTitle, Spinner, StatCard } from "@/components/ui";
import { formatDateCN, weekdayCN } from "@/lib/utils";
import { formatAmount, splitBudget } from "@/lib/money";
import { paceLabel } from "@/lib/constants";
import type { OverviewData } from "@/lib/types";

export default function OverviewPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<OverviewData | null>(null);

  useEffect(() => {
    api
      .get<OverviewData>(`/api/travels/${params.id}/overview`)
      .then(setData)
      .catch((e) => toast.error(e instanceof Error ? e.message : "加载失败"));
  }, [params.id]);

  if (!data) return <Spinner label="正在读取概览…" />;

  const { travel, stats, planning, completeness } = data;
  const base = `/travels/${params.id}`;

  const statCards = [
    { label: "已导入资料", value: stats.sourceCount, unit: "份", icon: Inbox, href: `${base}/sources` },
    { label: "已整理资源", value: stats.resourceCount, unit: "个", icon: Library, href: `${base}/resources` },
    { label: "想去", value: stats.wantCount, unit: "个", icon: Star, href: `${base}/resources?status=want` },
    {
      label: "已完成天数",
      value: stats.completedDays,
      unit: `/ ${stats.totalDays} 天`,
      icon: CalendarCheck,
      href: `${base}/itinerary`,
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <MapPin size={12} />
            旅行工作台
          </>
        }
        title={travel.name}
        description={`${travel.destination} · ${formatDateCN(travel.startDate)} — ${formatDateCN(
          travel.endDate
        )} · ${travel.travelerCount} 人`}
        actions={
          data.hasActiveItinerary ? (
            <Badge tone="ok">已有正式行程</Badge>
          ) : (
            <Badge tone="muted">尚未生成行程</Badge>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map((s) => (
          <Link key={s.label} href={s.href} className="block">
            <StatCard label={s.label} value={s.value} unit={s.unit} icon={<s.icon size={16} />} />
          </Link>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-heading font-semibold">规划进度</h3>
            <span className="text-small text-muted">{planning.percent}%</span>
          </div>
          <Progress value={planning.percent} />
          <div className="mt-4 space-y-2">
            {planning.stages.map((s, i) => (
              <div key={s.key} className="flex items-center gap-2 text-small">
                <span
                  className={
                    s.done
                      ? "flex h-6 w-6 items-center justify-center rounded-full bg-okSoft text-meta text-ok"
                      : "flex h-6 w-6 items-center justify-center rounded-full bg-surfaceAlt text-meta text-muted"
                  }
                >
                  {s.done ? "✓" : i + 1}
                </span>
                <span className={s.done ? "text-ink" : "text-muted"}>{s.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 border-t border-line pt-3 text-small text-muted">
            {planning.currentLabel}
          </p>
        </Card>

        <Card className="p-6">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-heading font-semibold">行程完整度</h3>
            <span className="text-small text-muted">{completeness.overall}%</span>
          </div>
          <Progress value={completeness.overall} tone={completeness.overall >= 70 ? "ok" : "accent"} />
          <div className="mt-4 space-y-2">
            {completeness.days.map((d) => (
              <div key={d.date} className="flex items-center gap-2 text-small">
                <span className="w-[80px] shrink-0 text-muted">
                  {formatDateCN(d.date)} {weekdayCN(d.date)}
                </span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                  <div
                    className={
                      d.score >= 100
                        ? "h-full bg-ok"
                        : d.score > 0
                          ? "h-full bg-warn"
                          : "h-full bg-transparent"
                    }
                    style={{ width: `${d.score}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right text-faint">{d.score}</span>
              </div>
            ))}
          </div>
          {completeness.pendingCount > 0 ? (
            <p className="mt-3 border-t border-line pt-3 text-small text-warn">
              有 {completeness.pendingCount} 个项目待确认
            </p>
          ) : null}
        </Card>
      </div>

      <div className="mt-6">
        <Card className="p-6">
          <h3 className="mb-3 text-heading font-semibold">旅行信息</h3>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-small sm:grid-cols-3">
            <Info label="目的地" value={travel.destination} />
            <Info
              label="出行日期"
              value={`${formatDateCN(travel.startDate)} → ${formatDateCN(travel.endDate)}`}
            />
            <Info label="人数" value={`${travel.travelerCount} 人`} />
            <Info
              label="预算"
              value={
                travel.budget != null
                  ? (() => {
                      const s = splitBudget(
                        travel.budget,
                        travel.budgetType === "per_person" ? "per_person" : "total",
                        travel.travelerCount
                      );
                      return `合计 ¥${formatAmount(s.total)} · 人均 ¥${formatAmount(s.perPerson)}`;
                    })()
                  : "未填写"
              }
            />
            <Info label="节奏" value={paceLabel(travel.travelPace)} />
            <Info
              label="偏好"
              value={travel.preferences.length ? travel.preferences.join("、") : "未设置"}
            />
            {travel.specialRequirements ? (
              <div className="col-span-2 sm:col-span-3">
                <Info label="特殊需求" value={travel.specialRequirements} />
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      {stats.unscheduledWants > 0 ? (
        <div className="mt-4 flex items-start gap-2 rounded-sm border border-warn/30 bg-warnSoft px-4 py-3 text-small text-warn">
          <AlertCircle size={14} className="mt-1 shrink-0" />
          <span>
            还有 {stats.unscheduledWants} 个「想去」的资源没有安排进行程。
            <Link href={`${base}/plan`} className="ml-1 underline">
              去生成调整建议
            </Link>
          </span>
        </div>
      ) : null}

      <div className="mt-6">
        <SectionTitle title="快速开始" desc="按你现在的需要，直接跳到对应环节。" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: `${base}/sources`, label: "导入旅行攻略", desc: "图片、文字或网页链接", icon: Inbox },
            { href: `${base}/resources`, label: "查看旅行资源", desc: `${stats.resourceCount} 个已整理资源`, icon: Library },
            { href: `${base}/plan`, label: "生成 AI 行程", desc: "根据偏好与资源安排", icon: Sparkles },
            { href: `${base}/itinerary`, label: "查看每日行程", desc: "编辑时间轴与备注", icon: CalendarCheck },
          ].map((q) => {
            const Icon = q.icon;
            return (
              <Link key={q.label} href={q.href}>
                <Card className="group flex h-full items-start gap-3 p-4 transition hover:border-lineStrong">
                  <div className="rounded-sm bg-accentSoft p-2 text-accent">
                    <Icon size={15} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-body font-medium">
                      {q.label}
                      <ArrowRight
                        size={12}
                        className="text-faint transition group-hover:translate-x-0.5 group-hover:text-accent"
                      />
                    </div>
                    <div className="mt-1 truncate text-small text-muted">{q.desc}</div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-meta text-faint">{label}</div>
      <div className="mt-1 text-small text-ink">{value}</div>
    </div>
  );
}
