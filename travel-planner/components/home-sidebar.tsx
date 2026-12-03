"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronRight,
  Compass,
  LayoutGrid,
  MapPin,
  Pencil,
  Plus,
  Settings2,
  Sparkles,
} from "lucide-react";
import { cn, formatDateCN } from "@/lib/utils";
import { UNGROUPED_GROUP_ID } from "@/lib/home-summary";
import { GroupIcon } from "@/components/group-icon";
import { Button } from "@/components/ui";
import type { HomeTravelItem, TravelGroupItem } from "@/lib/types";

export const UNGROUPED_ID = UNGROUPED_GROUP_ID;

export type HomeSidebarProps = {
  groups: TravelGroupItem[];
  travels: HomeTravelItem[];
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
  travels,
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
  // 展开状态只存在本地：分组像文件夹，点一下展开里面的旅行
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // 从右侧选中某个分组时，顺手把它展开，避免「点了却没看见旅行」
  useEffect(() => {
    if (!selectedGroupId) return;
    setExpanded((prev) => {
      if (prev.has(selectedGroupId)) return prev;
      const next = new Set(prev);
      next.add(selectedGroupId);
      return next;
    });
  }, [selectedGroupId]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function groupTravels(groupId: string | null) {
    return travels.filter((t) => (groupId === null ? !t.groupId : t.groupId === groupId));
  }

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
          <FolderItem
            key={g.id}
            id={g.id}
            icon={<GroupIcon name={g.icon} size={15} />}
            label={g.name}
            travels={groupTravels(g.id)}
            expanded={expanded.has(g.id)}
            active={selectedGroupId === g.id}
            onToggle={() => {
              toggle(g.id);
              onSelect(g.id);
            }}
            onEdit={() => onEditGroup(g)}
          />
        ))}

        {ungroupedCount > 0 ? (
          <FolderItem
            id={UNGROUPED_ID}
            icon={<GroupIcon name="folder" size={15} />}
            label="未分组"
            travels={groupTravels(null)}
            expanded={expanded.has(UNGROUPED_ID)}
            active={selectedGroupId === UNGROUPED_ID}
            onToggle={() => {
              toggle(UNGROUPED_ID);
              onSelect(UNGROUPED_ID);
            }}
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

/** 分组 = 文件夹：点击展开/收起，展开后列出组里的旅行 */
function FolderItem({
  id,
  icon,
  label,
  travels,
  expanded,
  active,
  onToggle,
  onEdit,
}: {
  id: string;
  icon: React.ReactNode;
  label: string;
  travels: HomeTravelItem[];
  expanded: boolean;
  active: boolean;
  onToggle: () => void;
  onEdit?: () => void;
}) {
  const empty = travels.length === 0;
  return (
    <div className="group/item">
      <div className="relative">
        <button
          onClick={onToggle}
          aria-expanded={expanded}
          aria-current={active ? "page" : undefined}
          aria-controls={`folder-${id}`}
          className={cn(
            "flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-[16px] transition",
            active
              ? "bg-railActive font-medium text-white"
              : "text-[#a6b3ab] hover:bg-railHover hover:text-white"
          )}
        >
          <ChevronRight
            size={13}
            className={cn(
              "shrink-0 transition-transform duration-150",
              expanded ? "rotate-90" : "",
              active ? "text-[#57c39a]" : "text-[#6f7d75]"
            )}
          />
          <span className={active ? "text-[#57c39a]" : "text-[#7d8b83]"}>{icon}</span>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span
            className={cn(
              "shrink-0 rounded-md px-1.5 py-0.5 text-[13px] tabular-nums",
              onEdit ? "group-hover/item:hidden" : "",
              active ? "bg-white/10 text-white" : "text-[#6f7d75]"
            )}
          >
            {travels.length}
          </span>
        </button>
        {onEdit ? (
          <button
            onClick={onEdit}
            className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-md p-1 text-[#8f9c94] hover:bg-white/10 hover:text-white group-hover/item:block"
            aria-label={`编辑分组 ${label}`}
          >
            <Pencil size={12} />
          </button>
        ) : null}
      </div>

      {expanded ? (
        <div
          id={`folder-${id}`}
          className="mt-0.5 space-y-0.5 border-l border-white/[0.08] pl-2 ml-4"
        >
          {empty ? (
            <p className="px-2 py-1.5 text-[13px] leading-5 text-[#6f7d75]">
              这个分组还没有旅行
            </p>
          ) : (
            travels.map((t) => <TravelLink key={t.id} travel={t} />)
          )}
        </div>
      ) : null}
    </div>
  );
}

function TravelLink({ travel }: { travel: HomeTravelItem }) {
  return (
    <Link
      href={`/travels/${travel.id}`}
      className="flex flex-col gap-0.5 rounded-lg px-2 py-1.5 text-[14px] text-[#a6b3ab] transition hover:bg-railHover hover:text-white"
    >
      <span className="truncate leading-5">{travel.name}</span>
      <span className="flex items-center gap-1 text-[13px] leading-4 text-[#6f7d75]">
        <MapPin size={10} />
        <span className="truncate">{travel.destination}</span>
      </span>
      <span className="flex items-center gap-1 text-[13px] leading-4 text-[#6f7d75]">
        <CalendarDays size={10} />
        {formatDateCN(travel.startDate)} 起
        {travel.hasActiveItinerary ? (
          <span className="ml-1 rounded bg-white/10 px-1 text-[13px] text-[#8fc4ab]">有行程</span>
        ) : null}
      </span>
    </Link>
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
