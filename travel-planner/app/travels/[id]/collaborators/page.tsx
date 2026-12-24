"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { UserPlus, Users, Trash2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { Button, Empty, Input, PageHeader, Spinner } from "@/components/ui";
import type { ShareInfo, ShareMemberView } from "@/lib/types";

/**
 * 同行者页面：owner 看到成员名单 + 按用户名邀请 + 移除；
 * 协作者看到名单 + 「退出协作」。邀请发出后对方要在自己的
 * 列表页接受，接受前他看不到这份行程的任何内容。
 */
export default function CollaboratorsPage() {
  const params = useParams<{ id: string }>();
  const [info, setInfo] = useState<ShareInfo | null>(null);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .get<ShareInfo>(`/api/travels/${params.id}/shares`)
      .then(setInfo)
      .catch((e) => toast.error(e instanceof Error ? e.message : "加载失败"));
  }, [params.id]);

  useEffect(load, [load]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const name = username.trim();
    if (!name) return;
    setBusy(true);
    try {
      await api.post<ShareMemberView>(`/api/travels/${params.id}/shares`, {
        username: name,
      });
      toast.success(`已邀请 ${name}，等对方在列表页接受`);
      setUsername("");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "邀请失败");
    } finally {
      setBusy(false);
    }
  }

  async function remove(member: ShareMemberView) {
    setBusy(true);
    try {
      await api.del(`/api/travels/${params.id}/shares/${member.id}`);
      toast.message(
        member.status === "pending"
          ? `已撤回对 ${member.username} 的邀请`
          : `已将 ${member.username} 移出行程`
      );
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  if (!info) return <Spinner label="正在读取同行者…" />;

  const isOwner = info.myRole === "owner";
  const accepted = info.members.filter((m) => m.status === "accepted");
  const pending = info.members.filter((m) => m.status === "pending");

  return (
    <div>
      <PageHeader
        eyebrow="协作"
        title="同行者"
        description={
          isOwner
            ? "邀请其他人一起编辑这份行程。对方接受后，行程会出现在他的列表里，你们的修改互相可见。"
            : "这是由他人共享给你的行程，你们可以一起编辑。"
        }
      />

      {isOwner ? (
        <form
          onSubmit={invite}
          className="mt-8 flex max-w-md items-center gap-2"
        >
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="输入对方的用户名"
            aria-label="输入对方的用户名"
            className="flex-1"
          />
          <Button type="submit" variant="primary" disabled={busy || !username.trim()}>
            <UserPlus size={14} />
            邀请
          </Button>
        </form>
      ) : null}

      <div className="mt-8 space-y-8">
        {info.owner ? (
          <section>
            <div className="text-meta font-semibold uppercase tracking-eyebrow text-ink/50">
              行程创建者
            </div>
            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 text-accent">
                <Users size={15} />
              </span>
              <div>
                <div className="text-body font-medium text-ink">
                  {info.owner.displayName || info.owner.username}
                </div>
                <div className="text-small text-ink/55">@{info.owner.username}</div>
              </div>
            </div>
          </section>
        ) : null}

        <section>
          <div className="text-meta font-semibold uppercase tracking-eyebrow text-ink/50">
            一起编辑（{accepted.length}）
          </div>
          {accepted.length === 0 ? (
            <div className="mt-3">
              <Empty
                icon={<Users size={18} />}
                title="还没有同行者"
                description="邀请同行者后，大家可以一起整理资料、编辑每日行程。"
              />
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {accepted.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-2xl border border-line bg-paper px-4 py-3"
                >
                  <div>
                    <div className="text-body font-medium text-ink">
                      {m.displayName || m.username}
                    </div>
                    <div className="text-small text-ink/55">@{m.username}</div>
                  </div>
                  {isOwner ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => remove(m)}
                    >
                      <Trash2 size={13} />
                      移出
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {pending.length > 0 ? (
          <section>
            <div className="text-meta font-semibold uppercase tracking-eyebrow text-ink/50">
              等待接受（{pending.length}）
            </div>
            <ul className="mt-3 space-y-2">
              {pending.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-2xl border border-dashed border-line bg-paper px-4 py-3"
                >
                  <div>
                    <div className="text-body font-medium text-ink">
                      {m.displayName || m.username}
                    </div>
                    <div className="text-small text-ink/55">
                      @{m.username} · 邀请已发出，等对方接受
                    </div>
                  </div>
                  {isOwner ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => remove(m)}
                    >
                      <Trash2 size={13} />
                      撤回
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {!isOwner ? (
          <section className="border-t border-line pt-6">
            <Button
              variant="outline"
              disabled={busy || !info.myShareId}
              onClick={() => {
                const me = info.members.find((m) => m.id === info.myShareId);
                if (me) remove(me);
              }}
              className="text-danger"
            >
              <LogOut size={14} />
              退出协作
            </Button>
            <p className="mt-2 text-small text-ink/50">
              退出后这份行程将从你的列表里消失，对方不会再看到你的改动。
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
