"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/client";
import { Button, Field, Input } from "@/components/ui";

type Mode = "login" | "register";

const COPY = {
  login: {
    eyebrow: "欢迎回来",
    title: "登录",
    submit: "登录",
    switchText: "还没有账号？",
    switchLabel: "注册一个",
    switchHref: "/register",
  },
  register: {
    eyebrow: "第一次来",
    title: "注册",
    submit: "创建账号",
    switchText: "已经有账号了？",
    switchLabel: "去登录",
    switchHref: "/login",
  },
} as const;

/**
 * 登录 / 注册表单。两种模式共用一个组件：
 * 字段差异只有「确认密码」，避免两套表单慢慢长歪。
 */
export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const copy = COPY[mode];

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = params.get("next") || "/";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "register" && password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }

    setBusy(true);
    try {
      await api.post(mode === "register" ? "/api/auth/register" : "/api/auth/login", {
        username,
        password,
      });
      router.replace(next);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请稍后再试");
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-[360px]">
      <div className="text-meta font-semibold uppercase tracking-eyebrow text-accent">
        {copy.eyebrow}
      </div>
      <h2 className="mt-2 text-title font-bold text-ink">{copy.title}</h2>
      <p className="mt-2 text-small leading-5 text-ink/60">
        {mode === "login"
          ? "用你的用户名和密码进入自己的工作台。"
          : "注册后你会拥有一套独立的旅行数据，别人的计划不会出现在你的列表里。"}
      </p>

      <form onSubmit={submit} className="mt-8 space-y-4">
        <Field label="用户名" required>
          <Input
            name="username"
            aria-label="用户名"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="2–20 个字符"
            required
          />
        </Field>

        <Field label="密码" required hint={mode === "register" ? "至少 8 位" : undefined}>
          <Input
            name="password"
            aria-label="密码"
            type="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="至少 8 位"
            required
          />
        </Field>

        {mode === "register" ? (
          <Field label="确认密码" required>
            <Input
              name="confirm"
              aria-label="确认密码"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="再输入一次"
              required
            />
          </Field>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-sm bg-dangerSoft px-4 py-2 text-small text-danger">
            {error}
          </p>
        ) : null}

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : null}
          {copy.submit}
        </Button>
      </form>

      <p className="mt-6 text-small text-ink/60">
        {copy.switchText}{" "}
        <Link href={copy.switchHref} className="font-medium text-accent hover:underline">
          {copy.switchLabel}
        </Link>
      </p>
    </div>
  );
}

/** 左侧海报栏：与落地页同一套语言，登录页不另起一套视觉 */
export function AuthAside() {
  return (
    <aside className="relative hidden w-[39%] shrink-0 flex-col justify-between bg-flame px-[88px] py-12 lg:flex">
      <Link
        href="/"
        aria-label="旅行计划助手"
        className="inline-flex items-center gap-3 text-ink transition-opacity hover:opacity-80"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-flame">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
            <path d="M15.5 8.5 13 14l-5.5 2.5L10 11z" fill="currentColor" />
          </svg>
        </span>
        <span className="text-heading font-bold tracking-display">旅行计划助手</span>
      </Link>

      <div>
        <h1 className="poster poster-sm w-max text-hero text-ink">
          Your trips,
          <br />
          your own.
        </h1>
        <p className="mt-8 max-w-[320px] text-body leading-6 text-ink/80">
          每个人的旅行计划只属于自己。登录后看到的所有内容，都只来自你的账号。
        </p>
      </div>

      <p className="text-meta text-ink/60">本地优先 · 数据按账号隔离</p>
    </aside>
  );
}
