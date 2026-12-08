"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { api } from "@/lib/client";
import type { AuthUser } from "@/lib/auth/session";

/**
 * 侧栏底部的账号区：当前用户名 + 退出登录。
 * 用户名从 /api/auth/me 取，接口同时是「会话是否还有效」的探针。
 */
export function AccountMenu() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    // 取不到就保持「正在读取账号」以外的空白态，不打断侧栏渲染
    (async () => {
      try {
        const me = await api.get<AuthUser>("/api/auth/me");
        if (alive) setUser(me);
      } catch {
        /* 未登录时 middleware 会先把页面带去登录页，这里静默即可 */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function signOut() {
    setBusy(true);
    try {
      await api.post("/api/auth/logout");
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paperDeep text-meta font-semibold text-ink/70">
        {(user?.displayName ?? user?.username ?? "·").slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1 truncate text-small text-ink/70">
        {user?.displayName ?? user?.username ?? "正在读取账号"}
      </span>
      <button
        onClick={signOut}
        disabled={busy}
        aria-label="退出登录"
        title="退出登录"
        className="flex h-8 w-8 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-paperDeep hover:text-ink disabled:opacity-50"
      >
        <LogOut size={15} />
      </button>
    </div>
  );
}
