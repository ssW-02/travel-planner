"use client";

import React, { useEffect } from "react";
import { cn } from "@/lib/utils";
import { Loader2, X } from "lucide-react";

const toneMap: Record<string, string> = {
  primary:
    "bg-accent text-white shadow-soft hover:bg-accentDeep active:bg-accentDeep disabled:bg-accent/45",
  outline: "border border-lineStrong bg-white text-ink hover:border-[#c6d2c9] hover:bg-paper",
  ghost: "text-muted hover:bg-[#f0f0ec] hover:text-ink",
  danger: "border border-[#efc7c3] bg-dangerSoft text-danger hover:bg-[#f8dcd9]",
  subtle: "bg-accentSoft text-accent hover:bg-[#d9ece1]",
  dark: "bg-ink text-white hover:bg-black",
};

const sizeMap = {
  sm: "h-8 px-3 text-[15px] rounded-lg",
  md: "h-10 px-4 text-[16px] rounded-xl",
  lg: "h-11 px-5 text-[17px] rounded-xl",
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
        "inline-flex items-center justify-center gap-1.5 font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-60",
        sizeMap[size],
        toneMap[variant],
        className
      )}
    >
      {loading ? <Loader2 size={15} className="animate-spin" /> : null}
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
        "rounded-2xl border border-line bg-surface shadow-soft",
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
  muted: "bg-[#f0f0ec] text-muted",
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
        "inline-flex items-center gap-1 rounded-md px-2 py-[3px] text-[14px] font-medium leading-4",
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
        <div className="mb-1.5 flex items-center gap-1 text-[15px] font-medium text-inkSoft">
          {label}
          {required ? <span className="text-danger">*</span> : null}
        </div>
      ) : null}
      {children}
      {error ? (
        <span className="mt-1 block text-[14px] text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[14px] leading-5 text-faint">{hint}</span>
      ) : null}
    </div>
  );
}

const controlCls =
  "w-full rounded-xl border border-lineStrong bg-white px-3 text-ink outline-none transition placeholder:text-[#a6ada4] hover:border-[#c6d2c9] focus:border-accent focus:ring-4 focus:ring-accentSoft disabled:bg-paper disabled:text-muted";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlCls, "h-10 text-[16px]", className)} />;
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(controlCls, "min-h-[96px] py-2 text-[16px] leading-6", className)}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn(controlCls, "h-10 pr-8 text-[16px]", className)}>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101512]/45 p-4 backdrop-blur-[2px]">
      <div
        className="fade-up w-full rounded-2xl border border-line bg-surface shadow-lift"
        style={{ maxWidth: width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h3 className="text-[18px] font-semibold tracking-display">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted transition hover:bg-paper hover:text-ink"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-line bg-[#fbfbf8] px-5 py-3">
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
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-[16px] leading-7 text-muted">{description}</p>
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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8dcd6] bg-white/70 px-6 py-16 text-center">
      {icon ? (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accentSoft text-accent">
          {icon}
        </div>
      ) : null}
      <p className="text-[17px] font-medium text-ink">{title}</p>
      {description ? (
        <p className="mt-1.5 max-w-md text-[15px] leading-7 text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-[16px] text-muted">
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
      className="w-full overflow-hidden rounded-full bg-[#ecefe9]"
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all duration-500",
          tone === "ok" ? "bg-ok" : "bg-accent"
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** 页面级标题：eyebrow 小标签 + 大标题 + 说明 + 右侧操作 */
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
        "mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-2 flex items-center gap-1.5 text-[14px] font-medium uppercase tracking-[0.08em] text-faint">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-[30px] font-semibold leading-tight tracking-display text-ink">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[16px] leading-7 text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** 统计卡：数值大、标签小、可点击 */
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
  const toneCls: Record<string, string> = {
    accent: "bg-accentSoft text-accent",
    ok: "bg-okSoft text-ok",
    warn: "bg-warnSoft text-warn",
    muted: "bg-[#f0f0ec] text-muted",
  };

  const inner = (
    <Card
      hoverable
      className="flex h-full items-center gap-3.5 p-4"
      onClick={onClick}
      role={onClick ? "button" : undefined}
    >
      {icon ? (
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
            toneCls[tone]
          )}
        >
          {icon}
        </span>
      ) : null}
      <span className="min-w-0">
        <span className="block truncate text-[14px] text-muted">{label}</span>
        <span className="mt-0.5 flex items-baseline gap-1">
          <span className="text-[26px] font-semibold leading-none tracking-display text-ink">
            {value}
          </span>
          {unit ? <span className="text-[14px] text-faint">{unit}</span> : null}
        </span>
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

/** 分段选择器：用于总额/人均、筛选等二选一场景 */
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
      className={cn("inline-flex gap-1 rounded-xl bg-[#f0f0ec] p-1", className)}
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
            "rounded-lg px-3 py-1.5 text-[15px] font-medium transition",
            value === o.value
              ? "bg-white text-ink shadow-soft"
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
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[22px] font-semibold tracking-display text-ink">{title}</h2>
        {desc ? <p className="mt-1.5 text-[15px] leading-6 text-muted">{desc}</p> : null}
      </div>
      {right}
    </div>
  );
}
