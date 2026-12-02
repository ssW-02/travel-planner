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
} from "lucide-react";
import { api } from "@/lib/client";
import { cn, formatDateCN } from "@/lib/utils";
import type { TravelItem } from "@/lib/types";

const NAV = [
  { href: "", label: "旅行概览", icon: LayoutDashboard },
  { href: "/settings", label: "基础信息", icon: Settings2 },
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
      <aside className="sticky top-0 flex h-screen w-[228px] shrink-0 flex-col border-r border-line bg-[#f7f5f0]">
        <div className="px-4 pb-4 pt-5">
          <Link
            href="/"
            className="mb-4 inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
          >
            <ArrowLeft size={12} />
            我的旅行
          </Link>
          <div className="text-[14px] font-medium leading-5">
            {travel?.name ?? "载入中…"}
          </div>
          {travel ? (
            <div className="mt-1 text-[11px] leading-4 text-muted">
              {travel.destination}
              <br />
              {formatDateCN(travel.startDate)} — {formatDateCN(travel.endDate)} ·{" "}
              {travel.travelerCount} 人
            </div>
          ) : null}
        </div>

        <nav className="flex-1 space-y-0.5 px-2">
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
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition",
                  active
                    ? "bg-white font-medium text-ink shadow-sm"
                    : "text-muted hover:bg-white/70 hover:text-ink"
                )}
              >
                <Icon size={15} className={active ? "text-accent" : "text-[#a8a69e]"} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="px-4 py-4 text-[10px] leading-4 text-[#b5b3aa]">
          所有模块都可以自由切换，
          <br />
          不必按顺序完成。
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1120px] px-7 py-8">{children}</div>
      </div>
    </div>
  );
}
