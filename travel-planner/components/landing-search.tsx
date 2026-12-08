"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Search, X } from "lucide-react";
import { api } from "@/lib/client";
import { resolveCover } from "@/lib/cover";
import { cn, formatDateCN } from "@/lib/utils";
import type { TravelSearchResult } from "@/lib/types";

/**
 * 落地页的搜索条：地点 / 日期 / 人数 → 找到对应的旅行计划。
 *
 * 只读、只跳转，不改任何数据。结果面板浮在照片上，不把首屏撑高。
 */
export function LandingSearch() {
  const [destination, setDestination] = useState("");
  const [date, setDate] = useState("");
  const [travelers, setTravelers] = useState("");
  const [result, setResult] = useState<TravelSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (destination.trim()) params.set("destination", destination.trim());
      if (date) params.set("date", date);
      if (travelers.trim()) params.set("travelers", travelers.trim());
      setResult(await api.get<TravelSearchResult>(`/api/travels/search?${params.toString()}`));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "搜索失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  /** 关闭结果/错误面板：面板是浮层，不该一直压在照片上 */
  function clearResult() {
    setResult(null);
    setError(null);
  }

  return (
    <div className="relative w-full max-w-[600px] lg:w-[38.7vw] lg:max-w-none">
      <form
        role="search"
        aria-label="搜索旅行计划"
        onSubmit={onSubmit}
        className="glass flex w-full items-center gap-1 rounded-full border border-white/70 p-4 shadow-soft"
      >
        <label className="flex h-[64px] min-w-0 flex-1 items-center gap-2 px-6">
          <span className="sr-only">目的地</span>
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="目的地"
            className="w-full min-w-0 bg-transparent text-title font-normal text-ink outline-none placeholder:text-ink/60"
          />
        </label>

        <span className="h-10 w-px shrink-0 bg-line" aria-hidden />

        <label className="flex h-[64px] min-w-0 flex-1 items-center gap-2 px-6">
          <span className="sr-only">日期</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full min-w-0 bg-transparent text-title font-normal text-ink outline-none placeholder:text-ink/60"
          />
        </label>

        <span className="h-10 w-px shrink-0 bg-line" aria-hidden />

        <label className="flex h-[64px] min-w-0 flex-1 items-center gap-2 px-6">
          <span className="sr-only">旅行人数</span>
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={travelers}
            onChange={(e) => setTravelers(e.target.value)}
            placeholder="旅行人数"
            className="w-full min-w-0 bg-transparent text-title font-normal text-ink outline-none placeholder:text-ink/60"
          />
        </label>

        <button
          type="submit"
          aria-label="搜索旅行计划"
          disabled={loading}
          className={cn(
            "btn-primary flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-full bg-ink text-white transition-colors",
            loading ? "opacity-70" : "hover:bg-inkSoft"
          )}
        >
          {loading ? <Loader2 size={24} className="animate-spin" /> : <Search size={24} />}
        </button>
      </form>

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-sm bg-ink/80 px-4 py-2 text-small text-white">
          <p className="min-w-0 flex-1">{error}</p>
          <button
            type="button"
            onClick={clearResult}
            aria-label="关闭搜索结果"
            title="关闭"
            className="shrink-0 rounded-full p-1 transition-colors hover:bg-white/20"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {result ? (
        <div className="glass absolute inset-x-0 top-[calc(100%+16px)] max-h-[320px] overflow-y-auto rounded-lg border border-white/70 p-2 shadow-lift scroll-thin">
          <button
            type="button"
            onClick={clearResult}
            aria-label="关闭搜索结果"
            title="关闭"
            className="absolute right-3 top-3 z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-ink/10 hover:text-ink"
          >
            <X size={14} />
          </button>
          {result.total === 0 ? (
            <p className="px-4 py-4 pr-12 text-small text-ink/70">
              没有找到匹配的旅行计划，换个地点或日期试试。
            </p>
          ) : (
            <>
              <p className="px-4 py-2 text-meta text-ink/60">找到 {result.total} 个旅行计划</p>
              {result.travels.map((t) => (
                <Link
                  key={t.id}
                  href={`/travels/${t.id}`}
                  className="flex items-center gap-3 rounded-sm px-4 py-3 transition-colors hover:bg-white/70"
                >
                  <img
                    src={resolveCover(t)}
                    alt=""
                    loading="lazy"
                    className="h-12 w-12 shrink-0 rounded-sm object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold text-ink">{t.name}</span>
                    <span className="mt-1 flex items-center gap-2 text-meta text-ink/60">
                      <span className="truncate">{t.destination}</span>
                      <span className="text-lineStrong">·</span>
                      <span className="whitespace-nowrap">
                        {formatDateCN(t.startDate)} — {formatDateCN(t.endDate)}
                      </span>
                      <span className="text-lineStrong">·</span>
                      <span className="whitespace-nowrap">{t.travelerCount} 人</span>
                    </span>
                  </span>
                </Link>
              ))}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
