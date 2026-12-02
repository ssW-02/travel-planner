"use client";

import React, { useEffect } from "react";
import { cn } from "@/lib/utils";
import { Loader2, X } from "lucide-react";

const toneMap: Record<string, string> = {
  primary: "bg-accent text-white hover:bg-[#14508b] disabled:bg-[#a8c2da]",
  outline: "border border-line bg-white text-ink hover:bg-paper",
  ghost: "text-muted hover:bg-[#f1efe8] hover:text-ink",
  danger: "bg-dangerSoft text-danger border border-[#f0c4c4] hover:bg-[#f9dcdc]",
  subtle: "bg-accentSoft text-accent hover:bg-[#d8e8f8]",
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
  size?: "sm" | "md";
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70",
        size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]",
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
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn("rounded-xl border border-line bg-white card-shadow", className)}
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
  muted: "bg-[#f1efe8] text-muted",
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
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] leading-4",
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
    <label className={cn("block", className)}>
      {label ? (
        <span className="mb-1 flex items-center gap-1 text-[12px] font-medium text-muted">
          {label}
          {required ? <span className="text-danger">*</span> : null}
        </span>
      ) : null}
      {children}
      {error ? (
        <span className="mt-1 block text-[11px] text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[11px] text-[#a8a69e]">{hint}</span>
      ) : null}
    </label>
  );
}

const controlCls =
  "w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-ink outline-none transition focus:border-[#9dc0e2] focus:ring-2 focus:ring-[#e6f1fb] placeholder:text-[#b5b3aa]";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlCls, "h-9", className)} />;
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(controlCls, "min-h-[88px] leading-6", className)} />;
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn(controlCls, "h-9 pr-8", className)}>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1a]/30 p-4">
      <div
        className="fade-up w-full rounded-2xl border border-line bg-white shadow-lg"
        style={{ maxWidth: width }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="text-[15px] font-medium">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-muted hover:bg-[#f1efe8]"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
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
      width={420}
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
      <p className="text-[13px] leading-6 text-muted">{description}</p>
    </Modal>
  );
}

export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#dcd9d0] bg-white/60 px-6 py-14 text-center">
      <p className="text-[14px] font-medium text-ink">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-[12px] leading-6 text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted">
      <Loader2 size={15} className="animate-spin" />
      {label ?? "加载中…"}
    </div>
  );
}

export function Progress({ value, tone = "accent" }: { value: number; tone?: "accent" | "ok" }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#eeece5]">
      <div
        className={cn("h-full rounded-full transition-all", tone === "ok" ? "bg-ok" : "bg-accent")}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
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
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[17px] font-medium tracking-tight text-ink">{title}</h2>
        {desc ? <p className="mt-1 text-[12px] leading-5 text-muted">{desc}</p> : null}
      </div>
      {right}
    </div>
  );
}
