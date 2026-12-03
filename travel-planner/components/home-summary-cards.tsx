"use client";

import { CalendarDays, Compass, FolderInput, Sparkles } from "lucide-react";
import { StatCard } from "@/components/ui";
import type { TravelSummary } from "@/lib/home-summary";

/**
 * 首页汇总卡。
 *
 * showGroupCard=false 用于「某个分组」视角：只看这一组的旅行，
 * 组内再统计「有多少个分组」没有意义，所以这一项不出现。
 */
export function HomeSummaryCards({
  summary,
  groupCount,
  showGroupCard,
}: {
  summary: TravelSummary;
  groupCount: number;
  showGroupCard: boolean;
}) {
  return (
    <div className={showGroupCard ? "grid grid-cols-2 gap-3 lg:grid-cols-4" : "grid grid-cols-3 gap-3"}>
      <StatCard
        label="旅行总数"
        value={summary.total}
        unit="个"
        icon={<Compass size={16} />}
      />
      <StatCard
        label="已有行程"
        value={summary.planned}
        unit="个"
        tone="ok"
        icon={<CalendarDays size={16} />}
      />
      {showGroupCard ? (
        <StatCard
          label="分组"
          value={groupCount}
          unit="组"
          tone="warn"
          icon={<FolderInput size={16} />}
        />
      ) : null}
      <StatCard
        label="待规划"
        value={summary.pending}
        unit="个"
        tone="muted"
        icon={<Sparkles size={16} />}
      />
    </div>
  );
}
