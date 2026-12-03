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
      <aside className="sticky top-0 flex h-screen w-[240px] shrink-0 flex-col bg-rail text-railText">
        <div className="px-4 pb-4 pt-5">
          <Link
            href="/"
            className="mb-5 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[12px] text-[#8f9c94] transition hover:text-white"
          >
            <ArrowLeft size={13} />
            我的旅行
          </Link>

          <div className="rounded-xl bg-white/[0.06] p-3">
            <div className="truncate text-[15px] font-medium leading-6 text-white">
              {travel?.name ?? "载入中…"}
            </div>
            {travel ? (
              <>
                <div className="mt-1 flex items-center gap-1 text-[12px] leading-5 text-[#9aa79f]">
                  <MapPin size={11} className="shrink-0" />
                  <span className="truncate">{travel.destination}</span>
                </div>
                <div className="mt-0.5 text-[12px] leading-5 text-[#8f9c94]">
                  {formatDateCN(travel.startDate)} — {formatDateCN(travel.endDate)} ·{" "}
                  {travel.travelerCount} 人
                </div>
              </>
            ) : null}
          </div>
        </div>

        <div className="px-4 pb-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-[#6f7d75]">
          工作台
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3 scroll-thin">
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
                  "group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition",
                  active
                    ? "bg-railActive font-medium text-white"
                    : "text-[#a6b3ab] hover:bg-railHover hover:text-white"
                )}
              >
                {active ? (
                  <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[#57c39a]" />
                ) : null}
                <Icon
                  size={15}
                  className={active ? "text-[#57c39a]" : "text-[#7d8b83] group-hover:text-white"}
                />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.07] px-4 py-4 text-[11px] leading-5 text-[#6f7d75]">
          所有模块都可以自由切换，
          <br />
          不必按顺序完成。
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1160px] px-8 py-9">{children}</div>
      </div>
    </div>
  );
}
