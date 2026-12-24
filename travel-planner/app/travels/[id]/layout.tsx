"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Settings2,
  Inbox,
  Library,
  Sparkles,
  CalendarRange,
  TrainFront,
  History,
  ArrowLeft,
  MapPin,
  Users,
} from "lucide-react";
import { api } from "@/lib/client";
import { cn, formatDateCN } from "@/lib/utils";
import { resolveCover } from "@/lib/cover";
import type { TravelItem } from "@/lib/types";

const NAV = [
  { href: "", label: "旅行概览", icon: LayoutDashboard },
  { href: "/settings", label: "基础信息", icon: Settings2 },
  { href: "/collaborators", label: "同行者", icon: Users },
  { href: "/sources", label: "资料收集", icon: Inbox },
  { href: "/resources", label: "旅行资源库", icon: Library },
  { href: "/plan", label: "AI 行程规划", icon: Sparkles },
  { href: "/itinerary", label: "每日行程", icon: CalendarRange },
  { href: "/bookings", label: "交通与住宿", icon: TrainFront },
  { href: "/versions", label: "历史版本", icon: History },
];

export default function TravelLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const [travel, setTravel] = useState<TravelItem | null>(null);

  useEffect(() => {
    api
      .get<TravelItem>(`/api/travels/${params.id}`)
      .then(setTravel)
      .catch(() => setTravel(null));
  }, [params.id]);

  const base = `/travels/${params.id}`;

  return (
    <div className="flex min-h-screen">
      {/* 与首页同一块纯白素底 + 发丝线；顶部放一张目的地封面小图作为旅行身份 */}
      <aside className="sticky top-0 flex h-screen w-[256px] shrink-0 flex-col border-r border-line bg-paper">
        <div className="px-6 pt-6">
          <Link
            href="/trips"
            className="inline-flex items-center gap-1 rounded-full text-meta text-ink/60 transition-colors hover:text-ink"
          >
            <ArrowLeft size={12} />
            我的旅行
          </Link>

          {travel ? (
            <div className="mt-6 overflow-hidden rounded-2xl">
              <img
                src={resolveCover(travel)}
                alt=""
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          ) : null}

          <div className="mt-4">
            <div className="text-title text-ink">{travel?.name ?? "载入中…"}</div>
            {travel ? (
              <div className="mt-2 flex flex-col gap-1 text-small text-ink/60">
                <span className="flex items-center gap-1">
                  <MapPin size={11} className="shrink-0" />
                  <span className="truncate">{travel.destination}</span>
                </span>
                <span>
                  {formatDateCN(travel.startDate)} — {formatDateCN(travel.endDate)} ·{" "}
                  {travel.travelerCount} 人
                </span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-8 px-6 pb-2 text-meta font-semibold uppercase tracking-eyebrow text-ink/50">
          工作台
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-3 scroll-thin">
          {NAV.map((item) => {
            const href = `${base}${item.href}`;
            const active =
              item.href === ""
                ? pathname === base
                : pathname === href || pathname.startsWith(`${href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={href}
                className={cn(
                  "flex h-10 items-center gap-2 rounded-full px-3 text-body transition-colors",
                  active
                    ? "bg-paperDeep font-semibold text-ink"
                    : "text-ink/80 hover:bg-paperDeep"
                )}
              >
                <Icon size={15} className={active ? "text-accent" : "text-ink/50"} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line px-6 py-4 text-small text-ink/50">
          所有模块都可以自由切换，不必按顺序完成。
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-content px-6 py-8 lg:px-10 lg:py-10">{children}</div>
      </div>
    </div>
  );
}
