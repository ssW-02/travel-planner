"use client";

import React, { useEffect } from "react";
import { cn } from "@/lib/utils";
import { Loader2, X } from "lucide-react";

/**
 * 基础组件层。
 *
 * 统一约定：
 * - 高度落在 8pt 上：sm 32 / md 40 / lg 48
 * - 圆角：控件 10px、玻璃面板 16px、图片卡与弹窗 24px、按钮胶囊
 * - 材质：卡片是玻璃白 + 发丝线；投影只留给玻璃层，静态块不加
 * - 字号只用 text-hero/display/title/heading/body/small/meta
 */

const toneMap: Record<string, string> = {
  primary:
    "btn-primary bg-ink text-white hover:bg-inkSoft active:bg-ink disabled:bg-line disabled:text-faint disabled:opacity-100 disabled:hover:translate-y-0",
  outline:
    "border border-ink/20 bg-transparent text-ink hover:border-ink/60 hover:bg-white/60 disabled:text-faint",
  ghost: "text-muted hover:bg-paperDeep hover:text-ink",
  danger: "border border-transparent bg-dangerSoft text-danger hover:bg-danger/10",
  subtle: "bg-accentSoft text-accent hover:bg-accentSoftDeep",
  dark: "btn-primary bg-ink text-white hover:bg-inkSoft",
};

const sizeMap = {
  sm: "h-8 px-3 text-small rounded-full gap-1",
  md: "h-10 px-4 text-body rounded-full gap-2",
  lg: "h-12 px-6 text-body rounded-full gap-2",
  /* 海报胶囊：落地页参考图复刻尺寸（72px 高、40px 左右内边距） */
  poster: "h-[56px] px-8 text-heading rounded-full gap-2",
};

export function Button({
  variant = "outline",
  size = "md",
  loading,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof toneMap;
  size?: keyof typeof sizeMap;
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60",
        sizeMap[size],
        toneMap[variant],
        className
      )}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : null}
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  hoverable,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { hoverable?: boolean }) {
  return (
    <div
      {...props}
      className={cn(
        "glass rounded-lg border border-line",
        hoverable ? "card-lift cursor-pointer" : "",
        className
      )}
    >
      {children}
    </div>
  );
}

const badgeTone: Record<string, string> = {
  accent: "bg-accentSoft text-accent",
  ok: "bg-okSoft text-ok",
  warn: "bg-warnSoft text-warn",
  danger: "bg-dangerSoft text-danger",
  /* 「待规划」这类中性标签：白玻璃底 + 发丝线 + 墨字 */
  muted: "glass border border-line text-ink",
};

export function Badge({
  tone = "muted",
  children,
  className,
}: {
  tone?: keyof typeof badgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-meta font-medium",
        badgeTone[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("block", className)}>
      {label ? (
        <div className="mb-2 flex items-center gap-1 text-small font-medium text-ink/60">
          {label}
          {required ? <span className="text-danger">*</span> : null}
        </div>
      ) : null}
      {children}
      {error ? (
        <span className="mt-1 block text-meta text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-meta text-faint">{hint}</span>
      ) : null}
    </div>
  );
}

const controlCls =
  "w-full rounded-sm border border-lineStrong bg-white/80 px-4 text-body text-ink outline-none transition-colors placeholder:text-faint hover:border-ink/40 focus:border-accent focus:ring-2 focus:ring-flame/40 disabled:bg-paperDeep disabled:text-faint";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlCls, "h-10", className)} />;
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(controlCls, "min-h-[96px] py-2", className)} />;
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn(controlCls, "h-10 pr-8", className)}>
      {children}
    </select>
  );
}

export function Modal({
  open,
  onClose,
  title,
  width = 480,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: number;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6 backdrop-blur-[2px]">
      <div
        className="fade-up w-full rounded-2xl border border-white/70 bg-surface shadow-float"
        style={{ maxWidth: width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h3 className="text-heading font-bold text-ink">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-faint transition-colors hover:bg-paperDeep hover:text-ink"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-6 py-6 scroll-thin">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 rounded-b-2xl border-t border-line bg-surfaceAlt px-6 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = "确认",
  danger,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmText?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-small text-muted">{description}</p>
    </Modal>
  );
}

export function Empty({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-lineStrong bg-white/40 px-6 py-12 text-center">
      {icon ? (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accentSoft text-accent">
          {icon}
        </div>
      ) : null}
      <p className="text-body font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-md text-small text-muted">{description}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-small text-muted">
      <Loader2 size={16} className="animate-spin" />
      {label ?? "加载中…"}
    </div>
  );
}

export function Progress({
  value,
  tone = "accent",
  height = 6,
}: {
  value: number;
  tone?: "accent" | "ok";
  height?: number;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className="w-full overflow-hidden rounded-full bg-ink/10"
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all duration-500",
          tone === "ok" ? "bg-sea" : "bg-flame"
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** 页面级标题：眉标 + 32px 主标题 + 说明 + 右侧操作 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-8 flex flex-col gap-4 border-b border-line pb-8 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-2 flex items-center gap-2 text-meta font-semibold uppercase tracking-eyebrow text-accent">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-display font-bold text-ink">{title}</h1>
        {description ? (
          <p className="mt-3 max-w-2xl text-body text-ink/60">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** 统计卡：玻璃白大圆角卡，标签 12px、数值 32px 加粗，单位 12px */
export function StatCard({
  label,
  value,
  unit,
  icon,
  tone = "accent",
  onClick,
  href,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  icon?: React.ReactNode;
  tone?: "accent" | "ok" | "warn" | "muted";
  onClick?: () => void;
  href?: string;
}) {
  const inner = (
    <Card
      hoverable
      className="flex h-full flex-col justify-between gap-6 rounded-2xl p-6"
      onClick={onClick}
      role={onClick ? "button" : undefined}
    >
      <span className="flex items-center gap-2 text-meta font-semibold uppercase tracking-eyebrow text-muted">
        {icon ? <span className="shrink-0 text-accent">{icon}</span> : null}
        {label}
      </span>
      <span className="flex items-baseline gap-2">
        <span className="text-display tabular-nums text-ink">{value}</span>
        {unit ? <span className="text-meta text-faint">{unit}</span> : null}
      </span>
    </Card>
  );

  if (href) {
    return (
      <a href={href} className="block h-full">
        {inner}
      </a>
    );
  }
  return inner;
}

/** 分段选择器：总额/人均、筛选等二选一场景 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      className={cn("glass inline-flex gap-1 rounded-full border border-line p-1", className)}
      role="tablist"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 rounded-full px-4 text-small transition-colors",
            value === o.value
              ? "bg-paperDeep font-semibold text-ink"
              : "text-muted hover:text-ink"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SectionTitle({
  title,
  desc,
  right,
}: {
  title: string;
  desc?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-title font-bold text-ink">{title}</h2>
        {desc ? <p className="mt-1 text-small text-muted">{desc}</p> : null}
      </div>
      {right}
    </div>
  );
}
