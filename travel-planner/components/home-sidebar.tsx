"use client";

import { Compass, LayoutGrid, Plus, Settings2, Sparkles, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { GroupIcon } from "@/components/group-icon";
import { Button } from "@/components/ui";
import type { TravelGroupItem } from "@/lib/types";

export type HomeSidebarProps = {
  groups: TravelGroupItem[];
  totalCount: number;
  ungroupedCount: number;
  /** null 表示「全部旅行」 */
  selectedGroupId: string | null;
  onSelect: (groupId: string | null) => void;
  onCreateGroup: () => void;
  onEditGroup: (group: TravelGroupItem) => void;
  onCreateTravel: () => void;
  onOpenSettings: () => void;
  greeting: string;
  dateLabel: string;
};

export function HomeSidebar({
  groups,
  totalCount,
  ungroupedCount,
  selectedGroupId,
  onSelect,
  onCreateGroup,
  onEditGroup,
  onCreateTravel,
  onOpenSettings,
  greeting,
  dateLabel,
}: HomeSidebarProps) {
  return (
    <aside className="sticky top-0 flex h-screen w-[264px] shrink-0 flex-col bg-rail text-railText">
      {/* 品牌 + 问候语 */}
      <div className="px-4 pb-4 pt-5">
        <div className="flex items-center gap-2.5 px-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#57c39a] text-[#0d2a20]">
            <Compass size={18} />
          </span>
          <span className="min-w-0">
            <span className="block text-[16px] font-semibold leading-5 text-white">
              旅行计划助手
            </span>
            <span className="block text-[13px] leading-4 text-[#7d8b83]">{dateLabel}</span>
          </span>
        </div>

        <div className="mt-5 px-1">
          <div className="text-[22px] font-semibold leading-8 tracking-display text-white">
            {greeting}
          </div>
          <div className="mt-0.5 text-[14px] leading-5 text-[#8f9c94]">
            今天想安排哪一段旅程？
          </div>
        </div>
      </div>

      {/* 主导航 */}
      <div className="space-y-0.5 px-2">
        <SidebarItem
          icon={<LayoutGrid size={15} />}
          label="全部旅行"
          count={totalCount}
          active={selectedGroupId === null}
          onClick={() => onSelect(null)}
        />
      </div>

      {/* 分组 */}
      <div className="mt-5 flex items-center justify-between px-4 pb-1.5">
        <span className="text-[13px] font-medium uppercase tracking-[0.12em] text-[#6f7d75]">
          分组
        </span>
        <button
          onClick={onCreateGroup}
          className="rounded-md p-1 text-[#7d8b83] transition hover:bg-railHover hover:text-white"
          aria-label="新建分组"
          title="新建分组"
        >
          <Plus size={14} />
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3 scroll-thin">
        {groups.map((g) => (
          <div key={g.id} className="group/item relative">
            <SidebarItem
              icon={<GroupIcon name={g.icon} size={15} />}
              label={g.name}
              count={g.travelCount}
              active={selectedGroupId === g.id}
              onClick={() => onSelect(g.id)}
            />
            <button
              onClick={() => onEditGroup(g)}
              className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-md p-1 text-[#8f9c94] hover:bg-white/10 hover:text-white group-hover/item:block"
              aria-label={`编辑分组 ${g.name}`}
            >
              <Pencil size={12} />
            </button>
          </div>
        ))}

        {ungroupedCount > 0 ? (
          <SidebarItem
            icon={<GroupIcon name="folder" size={15} />}
            label="未分组"
            count={ungroupedCount}
            active={selectedGroupId === "__ungrouped__"}
            onClick={() => onSelect("__ungrouped__")}
          />
        ) : null}

        {groups.length === 0 ? (
          <p className="px-3 pt-2 text-[14px] leading-5 text-[#6f7d75]">
            还没有分组。按主题把旅行收进来，
            <br />
            找起来会快很多。
          </p>
        ) : null}
      </nav>

      {/* 底部操作 */}
      <div className="space-y-2 border-t border-white/[0.07] px-3 py-4">
        <Button variant="primary" className="w-full justify-start" onClick={onCreateTravel}>
          <Plus size={15} />
          新建旅行
        </Button>
        <div className="flex gap-2">
          <button
            onClick={onCreateGroup}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-2 py-2 text-[14px] text-[#b8c4bc] transition hover:bg-white/[0.1] hover:text-white"
          >
            <Sparkles size={12} />
            新建分组
          </button>
          <button
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-2 py-2 text-[14px] text-[#b8c4bc] transition hover:bg-white/[0.1] hover:text-white"
            aria-label="设置"
          >
            <Settings2 size={12} />
          </button>
        </div>
      </div>
    </aside>
  );
}

function SidebarItem({
  icon,
  label,
  count,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[16px] transition",
        active
          ? "bg-railActive font-medium text-white"
          : "text-[#a6b3ab] hover:bg-railHover hover:text-white"
      )}
    >
      <span className={active ? "text-[#57c39a]" : "text-[#7d8b83]"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          "shrink-0 rounded-md px-1.5 py-0.5 text-[13px] tabular-nums",
          active ? "bg-white/10 text-white" : "text-[#6f7d75]"
        )}
      >
        {count}
      </span>
    </button>
  );
}
