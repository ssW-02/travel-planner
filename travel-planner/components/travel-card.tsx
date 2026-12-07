"use client";

import Link from "next/link";
import { FolderInput, ImagePlus, MapPin, Trash2 } from "lucide-react";
import { resolveCover } from "@/lib/cover";
import { formatDateCN, tripDays } from "@/lib/utils";
import { Badge } from "@/components/ui";
import type { HomeTravelItem } from "@/lib/types";

export type TravelCardProps = {
  travel: HomeTravelItem;
  onDelete: () => void;
  onMove: () => void;
  /** 打开「更换封面」面板 */
  onPickCover: () => void;
};

/**
 * 旅行卡：三层结构。
 * 底层是封面照片（圆角 24，铺满），中层是锚在下半部的磨砂玻璃信息面板（圆角 16），
 * 顶层是状态标签。信息固定三行：标题 / 地点·日期 / 人数·资料·资源 + 状态。
 * 封面优先用用户自选的那张，没选过才按目的地自动匹配。
 */
export function TravelCard({ travel, onDelete, onMove, onPickCover }: TravelCardProps) {
  const days = tripDays(travel.startDate, travel.endDate);
  const cover = resolveCover(travel);
  return (
    <article className="trip-card group relative aspect-[4/3] overflow-hidden rounded-2xl bg-paperDeep shadow-soft">
      <img
        src={cover}
        alt=""
        loading="lazy"
        className="trip-card__img absolute inset-0 h-full w-full object-cover"
      />

      {/* 右上角：天数胶囊；悬停或键盘聚焦时让位给换封面、移动、删除 */}
      <span className="glass absolute right-4 top-4 flex h-8 items-center rounded-full border border-white/60 px-3 text-meta font-medium text-ink transition-opacity duration-200 group-focus-within:opacity-0 group-hover:opacity-0">
        {days} 天
      </span>
      <div className="absolute right-4 top-4 hidden gap-1 group-focus-within:flex group-hover:flex">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onPickCover();
          }}
          className="glass flex h-8 w-8 items-center justify-center rounded-full border border-white/60 text-ink/80 transition-colors hover:text-accent"
          aria-label={`更换封面 ${travel.name}`}
          title="更换封面"
        >
          <ImagePlus size={14} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onMove();
          }}
          className="glass flex h-8 w-8 items-center justify-center rounded-full border border-white/60 text-ink/80 transition-colors hover:text-accent"
          aria-label={`移动 ${travel.name}`}
          title="移动到分组"
        >
          <FolderInput size={14} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="glass flex h-8 w-8 items-center justify-center rounded-full border border-white/60 text-ink/80 transition-colors hover:text-danger"
          aria-label={`删除 ${travel.name}`}
          title="删除旅行"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <Link href={`/travels/${travel.id}`} className="absolute inset-x-4 bottom-4 block rounded-lg">
        <div className="trip-card__panel glass rounded-lg border border-white/60 p-4 shadow-soft">
          <h3 className="truncate text-heading text-ink">{travel.name}</h3>
          <div className="mt-1 flex items-center gap-1 text-small text-ink/70">
            <MapPin size={12} className="shrink-0" />
            <span className="truncate">{travel.destination}</span>
            <span className="shrink-0 text-lineStrong">·</span>
            <span className="shrink-0">{formatDateCN(travel.startDate)}起</span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="truncate text-meta text-ink/60">
              {travel.travelerCount} 人
              <span className="px-1 text-lineStrong">/</span>
              {travel.sourceCount} 份资料
              <span className="px-1 text-lineStrong">/</span>
              {travel.resourceCount} 个资源
            </span>
            {travel.hasActiveItinerary ? (
              <Badge tone="ok">已有行程</Badge>
            ) : (
              <Badge tone="muted">待规划</Badge>
            )}
          </div>
        </div>
      </Link>
    </article>
  );
}
