"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Mail, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { Button } from "@/components/ui";
import type { ShareInvitation } from "@/lib/types";

/**
 * 「待接受的共享邀请」卡片：放在旅行列表页标题区下面。
 * 自己拉数据、自己处理接受/拒绝，没有邀请时整块不渲染，
 * 列表页只需要插一行 <ShareInvites />。
 */
export function ShareInvites() {
  const router = useRouter();
  const [invites, setInvites] = useState<ShareInvitation[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<ShareInvitation[]>("/api/shares/invitations")
      // 拉不到、或后端返回了非预期结构，都静默隐藏，不阻塞列表页
      .then((list) => setInvites(Array.isArray(list) ? list : []))
      .catch(() => setInvites([]));
  }, []);

  useEffect(load, [load]);

  async function respond(id: string, action: "accept" | "decline") {
    setBusyId(id);
    try {
      await api.post(`/api/shares/${id}/respond`, { action });
      if (action === "accept") {
        toast.success("已加入协作，行程已出现在你的列表里");
        router.refresh();
      } else {
        toast.message("已拒绝邀请");
      }
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusyId(null);
    }
  }

  if (!invites || invites.length === 0) return null;

  return (
    <section
      aria-label="共享邀请"
      className="mt-6 space-y-3 rounded-2xl border border-line bg-paperSoft p-4"
    >
      <div className="flex items-center gap-2 text-meta font-semibold uppercase tracking-eyebrow text-accent">
        <Mail size={12} />
        邀你同行（{invites.length}）
      </div>
      {invites.map((inv) => (
        <div
          key={inv.id}
          className="flex flex-col gap-3 rounded-2xl border border-line bg-paper px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <div className="text-body font-semibold text-ink">
              「{inv.travel.name}」
            </div>
            <div className="mt-1 text-small text-ink/60">
              {inv.inviter?.displayName || inv.inviter?.username || "有人"} 鸣请你一起编辑这趟
              {inv.travel.destination} 的行程
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={busyId === inv.id}
              onClick={() => respond(inv.id, "accept")}
            >
              <Check size={13} />
              接受
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busyId === inv.id}
              onClick={() => respond(inv.id, "decline")}
            >
              <X size={13} />
              拒绝
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}
