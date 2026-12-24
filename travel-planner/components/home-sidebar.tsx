"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronRight,
  Home,
  LayoutGrid,
  MapPin,
  Pencil,
  Plus,
  Settings2,
} from "lucide-react";
import { cn, formatDateCN } from "@/lib/utils";
import { UNGROUPED_GROUP_ID } from "@/lib/home-summary";
import { greetingOf } from "@/lib/greeting";
import { GroupIcon } from "@/components/group-icon";
import { LoomMark } from "@/components/loom-mark";
import { Button } from "@/components/ui";
import { AccountMenu } from "@/components/account-menu";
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
  dateLabel: string;
};

/** 海岸橘圆形徽章：只给「新建」这类入口用，里面放白色线性图标 */
function BrandBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-flame text-white">
      {children}
    </span>
  );
}

/**
 * 首页侧栏：与页面同色的纯白素底，靠一条发丝线和主内容区分。
 * 顺序是 品牌 → 日期问候 → 分组树 → 底部新建入口，不放图片。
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
  dateLabel,
}: HomeSidebarProps) {
  // 展开状态只存在本地：分组像文件夹，点一下展开里面的旅行
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // 时间问候只在挂载时算一次，避免服务端/客户端跨整点时对不上
  const [greeting] = useState(() => greetingOf());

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
    <aside className="sticky top-0 flex h-screen w-[264px] shrink-0 flex-col border-r border-line bg-paper">
      {/* 品牌 */}
      <div className="px-6 pt-6">
        <Link href="/trips" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-flame text-white">
            <LoomMark size={18} />
          </span>
          <span className="text-heading font-bold tracking-display text-ink">TripLoom</span>
        </Link>

        {/* 时间问候：上午好 / 下午好 / 晚上好 */}
        <div className="mt-6">
          <span suppressHydrationWarning className="text-body font-semibold text-ink">
            {greeting}
          </span>
          <div className="mt-1 text-small text-ink/60">{dateLabel}</div>
          <p className="mt-3 text-small leading-5 text-ink/60">今天想安排哪一段旅程？</p>
        </div>
      </div>

      {/* 主导航：玻璃胶囊包住链接，当前项白底突出 */}
      <nav className="mt-8 space-y-1 px-3">
        {/* 回到落地页首页：列表页侧栏里唯一的「回首页」入口 */}
        <Link
          href="/"
          className="flex h-10 items-center gap-2 rounded-full px-3 text-body text-ink/80 transition-colors hover:bg-paperDeep"
        >
          <Home size={16} className="text-ink/50" />
          <span className="min-w-0 flex-1 truncate">回首页</span>
        </Link>
        <SidebarItem
          icon={<LayoutGrid size={16} />}
          label="全部旅行"
          count={totalCount}
          active={selectedGroupId === null}
          onClick={() => onSelect(null)}
        />
      </nav>

      {/* 分组树 */}
      <div className="mt-6 flex items-center justify-between px-6 pb-2">
        <span className="text-meta font-semibold uppercase tracking-eyebrow text-ink/50">分组</span>
        <button
          onClick={onCreateGroup}
          className="transition-transform duration-200 hover:-translate-y-0.5"
          aria-label="新建分组"
          title="新建分组"
        >
          <BrandBadge>
            <Plus size={12} />
          </BrandBadge>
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
          <p className="px-3 pt-2 text-small leading-5 text-ink/60">
            还没有分组。按主题把旅行收进来，找起来会快很多。
          </p>
        ) : null}
      </nav>

      {/* 底部操作 */}
      <div className="border-t border-line px-6 py-6">
        <Button variant="outline" className="w-full" onClick={onCreateTravel}>
          <Plus size={15} />
          新建旅行
        </Button>
        <div className="mt-3 flex items-center justify-between">
          <button
            onClick={onCreateGroup}
            className="flex items-center gap-2 text-small font-medium text-ink/70 transition-colors hover:text-ink"
            aria-label="新建分组"
          >
            <BrandBadge>
              <Plus size={12} />
            </BrandBadge>
            新建分组
          </button>
          <button
            onClick={onOpenSettings}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-paperDeep hover:text-ink"
            aria-label="设置"
          >
            <Settings2 size={15} />
          </button>
        </div>
        <AccountMenu />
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
            "flex h-10 w-full items-center gap-2 rounded-full px-3 text-left text-body transition-colors",
            active
              ? "bg-paperDeep font-semibold text-ink"
              : "text-ink/80 hover:bg-paperDeep"
          )}
        >
          <ChevronRight
            size={14}
            className={cn(
              "shrink-0 text-ink/40 transition-transform duration-200",
              expanded ? "rotate-90" : ""
            )}
          />
          <span className={active ? "text-accent" : "text-ink/50"}>{icon}</span>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span
            className={cn(
              "shrink-0 text-meta tabular-nums",
              onEdit ? "group-hover/item:hidden" : "",
              active ? "text-ink/60" : "text-ink/40"
            )}
          >
            {travels.length}
          </span>
        </button>
        {onEdit ? (
          <button
            onClick={onEdit}
            className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full p-1 text-ink/50 hover:bg-paperDeep hover:text-ink group-hover/item:block"
            aria-label={`编辑分组 ${label}`}
          >
            <Pencil size={12} />
          </button>
        ) : null}
      </div>

      {expanded ? (
        <div id={`folder-${id}`} className="ml-4 mt-1 space-y-1 border-l border-line pl-2">
          {empty ? (
            <p className="px-3 py-1 text-small text-ink/50">这个分组还没有旅行</p>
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
      className="flex flex-col gap-1 rounded-lg px-3 py-2 text-small text-ink/80 transition-colors hover:bg-paperDeep hover:text-ink"
    >
      <span className="truncate font-medium">{travel.name}</span>
      <span className="flex items-center gap-1 text-meta text-ink/50">
        <MapPin size={10} />
        <span className="truncate">{travel.destination}</span>
        <span className="text-lineStrong">·</span>
        <CalendarDays size={10} />
        {formatDateCN(travel.startDate)}
        {travel.hasActiveItinerary ? <span className="font-medium text-accent">有行程</span> : null}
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
        "flex h-10 w-full items-center gap-2 rounded-full px-3 text-left text-body transition-colors",
        active ? "bg-paperDeep font-semibold text-ink" : "text-ink/80 hover:bg-paperDeep"
      )}
    >
      <span className={active ? "text-accent" : "text-ink/50"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={cn("shrink-0 text-meta tabular-nums", active ? "text-ink/60" : "text-ink/40")}>
        {count}
      </span>
    </button>
  );
}
