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

/**
 * 首页侧栏：浅色纸感底 + 发丝线分栏。
 * 选中项脱离底色浮成一张白色小卡，形成最轻的一层材质对比。
 */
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
    <aside className="sticky top-0 flex h-screen w-[264px] shrink-0 flex-col border-r border-line bg-paperDeep">
      {/* 品牌 + 问候语 */}
      <div className="px-6 pb-6 pt-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-sm bg-ink text-white">
            <Compass size={16} />
          </span>
          <span className="font-display text-heading font-semibold tracking-display text-ink">
            旅行计划助手
          </span>
        </Link>
        <div className="mt-2 text-meta text-faint">{dateLabel}</div>

        <div className="mt-6">
          <div className="text-title font-semibold tracking-display text-ink">{greeting}</div>
          <div className="mt-1 text-small text-muted">今天想安排哪一段旅程？</div>
        </div>
      </div>

      {/* 主导航 */}
      <div className="px-3">
        <SidebarItem
          icon={<LayoutGrid size={16} />}
          label="全部旅行"
          count={totalCount}
          active={selectedGroupId === null}
          onClick={() => onSelect(null)}
        />
      </div>

      {/* 分组 */}
      <div className="mt-6 flex items-center justify-between px-6 pb-2">
        <span className="text-meta font-medium uppercase tracking-eyebrow text-faint">分组</span>
        <button
          onClick={onCreateGroup}
          className="rounded-sm p-1 text-faint transition-colors hover:bg-paperHover hover:text-ink"
          aria-label="新建分组"
          title="新建分组"
        >
          <Plus size={14} />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-3 scroll-thin">
        {groups.map((g) => (
          <FolderItem
            key={g.id}
            id={g.id}
            icon={<GroupIcon name={g.icon} size={16} />}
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
            icon={<GroupIcon name="folder" size={16} />}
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
          <p className="px-3 pt-2 text-small text-faint">
            还没有分组。按主题把旅行收进来，找起来会快很多。
          </p>
        ) : null}
      </nav>

      {/* 底部操作 */}
      <div className="space-y-2 border-t border-line px-3 py-4">
        <Button variant="outline" className="w-full justify-start" onClick={onCreateTravel}>
          <Plus size={15} />
          新建旅行
        </Button>
        <div className="flex gap-2">
          <button
            onClick={onCreateGroup}
            className="flex h-8 flex-1 items-center justify-center gap-1 rounded-sm border border-line text-meta text-muted transition-colors hover:border-lineStrong hover:text-ink"
          >
            <Plus size={12} />
            新建分组
          </button>
          <button
            onClick={onOpenSettings}
            className="flex h-8 w-8 items-center justify-center rounded-sm border border-line text-muted transition-colors hover:border-lineStrong hover:text-ink"
            aria-label="设置"
          >
            <Settings2 size={13} />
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
            "flex h-10 w-full items-center gap-2 rounded-sm px-3 text-left text-small transition-colors",
            active
              ? "bg-surface font-medium text-ink shadow-soft"
              : "text-inkSoft hover:bg-paperHover"
          )}
        >
          <ChevronRight
            size={14}
            className={cn(
              "shrink-0 text-faint transition-transform duration-150",
              expanded ? "rotate-90" : ""
            )}
          />
          <span className={active ? "text-accent" : "text-faint"}>{icon}</span>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span
            className={cn(
              "shrink-0 text-meta tabular-nums",
              onEdit ? "group-hover/item:hidden" : "",
              active ? "text-muted" : "text-faint"
            )}
          >
            {travels.length}
          </span>
        </button>
        {onEdit ? (
          <button
            onClick={onEdit}
            className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-sm p-1 text-faint hover:bg-paperHover hover:text-ink group-hover/item:block"
            aria-label={`编辑分组 ${label}`}
          >
            <Pencil size={12} />
          </button>
        ) : null}
      </div>

      {expanded ? (
        <div id={`folder-${id}`} className="ml-4 mt-1 space-y-1 border-l border-line pl-2">
          {empty ? (
            <p className="px-2 py-1 text-meta text-faint">这个分组还没有旅行</p>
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
      className="flex flex-col gap-1 rounded-sm px-2 py-2 text-small text-inkSoft transition-colors hover:bg-paperHover hover:text-ink"
    >
      <span className="truncate">{travel.name}</span>
      <span className="flex items-center gap-1 text-meta text-faint">
        <MapPin size={10} />
        <span className="truncate">{travel.destination}</span>
        <span className="text-lineStrong">·</span>
        <CalendarDays size={10} />
        {formatDateCN(travel.startDate)}
        {travel.hasActiveItinerary ? <span className="text-accent">有行程</span> : null}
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
        "flex h-10 w-full items-center gap-2 rounded-sm px-3 text-left text-small transition-colors",
        active ? "bg-surface font-medium text-ink shadow-soft" : "text-inkSoft hover:bg-paperHover"
      )}
    >
      <span className={active ? "text-accent" : "text-faint"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={cn("shrink-0 text-meta tabular-nums", active ? "text-muted" : "text-faint")}>
        {count}
      </span>
    </button>
  );
}
