"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, MapPin, Users, CalendarDays, Trash2, Plane } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { formatDateCN, weekdayCN } from "@/lib/utils";
import { Button, Card, Empty, ConfirmDialog, Spinner } from "@/components/ui";
import type { TravelItem } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const [travels, setTravels] = useState<TravelItem[] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TravelItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      setTravels(await api.get<TravelItem[]>("/api/travels"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
      setTravels([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/travels/${pendingDelete.id}`);
      toast.success("旅行已删除");
      setPendingDelete(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-12">
      <header className="mb-9 flex items-end justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[12px] text-muted">
            <Plane size={13} />
            本地旅行计划工作台
          </div>
          <h1 className="text-[26px] font-medium tracking-tight">我的旅行</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            把零散的攻略整理成一份可以持续修改、维护和更新的计划。
          </p>
        </div>
        <Link href="/travels/new">
          <Button variant="primary">
            <Plus size={15} />
            创建旅行
          </Button>
        </Link>
      </header>

      {travels === null ? (
        <Spinner label="正在读取旅行…" />
      ) : travels.length === 0 ? (
        <Empty
          title="还没有旅行计划"
          description="创建第一份旅行，从导入攻略开始。之后你可以随时回来调整日期、补充景点、重新生成行程。"
          action={
            <Link href="/travels/new">
              <Button variant="primary">
                <Plus size={15} />
                创建旅行
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {travels.map((t) => (
            <Card
              key={t.id}
              className="group relative cursor-pointer p-5 transition hover:border-[#cfd9e4] hover:shadow-sm"
            >
              <Link href={`/travels/${t.id}`} className="block">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-[15px] font-medium leading-6">{t.name}</h2>
                  <span className="shrink-0 rounded-md bg-[#f1efe8] px-1.5 py-0.5 text-[11px] text-muted">
                    {t.days} 天
                  </span>
                </div>
                <div className="mt-3 space-y-1.5 text-[12px] text-muted">
                  <div className="flex items-center gap-1.5">
                    <MapPin size={12} />
                    <span className="truncate">{t.destination}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CalendarDays size={12} />
                    {formatDateCN(t.startDate)} — {formatDateCN(t.endDate)}
                    <span className="text-[#bdbab1]">· {weekdayCN(t.startDate)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users size={12} />
                    {t.travelerCount} 人
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-3 border-t border-line pt-3 text-[11px] text-muted">
                  <span>{t.sourceCount ?? 0} 份资料</span>
                  <span className="text-[#dcd9d0]">|</span>
                  <span>{t.resourceCount ?? 0} 个资源</span>
                  {t.hasActiveItinerary ? (
                    <span className="ml-auto rounded bg-okSoft px-1.5 py-0.5 text-ok">已有行程</span>
                  ) : (
                    <span className="ml-auto rounded bg-[#f1efe8] px-1.5 py-0.5">未生成行程</span>
                  )}
                </div>
              </Link>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingDelete(t);
                }}
                className="absolute right-3 top-3 hidden rounded-md p-1.5 text-muted hover:bg-dangerSoft hover:text-danger group-hover:block"
                aria-label="删除旅行"
              >
                <Trash2 size={13} />
              </button>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleDelete}
        loading={deleting}
        danger
        confirmText="删除旅行"
        title={`删除「${pendingDelete?.name ?? ""}」？`}
        description="删除后将同时移除该旅行下的资料、资源、行程、交通住宿记录和全部历史版本，且无法恢复。"
      />
    </main>
  );
}
