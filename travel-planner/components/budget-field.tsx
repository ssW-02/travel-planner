"use client";

import { useEffect, useRef, useState } from "react";
import { Segmented } from "@/components/ui";
import { budgetHint, formatAmount, parseAmount, type BudgetType } from "@/lib/money";

const QUICK_AMOUNTS = [5000, 10000, 20000, 50000];

/**
 * 预算输入。
 *
 * 刻意分成「金额输入」+「口径切换」两块，并且不再包在 <label> 里：
 * 之前一个 label 套住 input 和 select，点哪都像在点同一个控件，
 * 金额栏看起来根本没法输入。
 */
export function BudgetField({
  value,
  type,
  travelerCount,
  onChange,
  onTypeChange,
}: {
  value: number | null;
  type: BudgetType;
  travelerCount: number;
  onChange: (value: number | null) => void;
  onTypeChange: (type: BudgetType) => void;
}) {
  const [text, setText] = useState(formatAmount(value));
  const inputRef = useRef<HTMLInputElement>(null);

  // 外部值变化（例如切换旅行）时同步，但不打断用户正在输入
  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    setText(formatAmount(value));
  }, [value]);

  function commit(raw: string) {
    const parsed = parseAmount(raw);
    setText(formatAmount(parsed));
    onChange(parsed);
  }

  return (
    <div>
      <div className="flex items-stretch gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-sm border border-lineStrong bg-surface px-3 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
          <span className="mr-1 shrink-0 text-body text-faint">¥</span>
          <input
            ref={inputRef}
            aria-label="预算金额"
            inputMode="numeric"
            value={text}
            placeholder="12000"
            onChange={(e) => {
              const raw = e.target.value;
              setText(raw);
              onChange(parseAmount(raw));
            }}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit((e.target as HTMLInputElement).value);
              }
            }}
            className="h-10 w-full bg-transparent text-body tabular-nums text-ink outline-none placeholder:text-faint"
          />
          <span className="ml-1 shrink-0 text-small text-faint">元</span>
        </div>

        <Segmented
          className="shrink-0"
          value={type}
          onChange={(v) => onTypeChange(v as BudgetType)}
          options={[
            { value: "total", label: "总预算" },
            { value: "per_person", label: "人均" },
          ]}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {QUICK_AMOUNTS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              setText(formatAmount(n));
              onChange(n);
            }}
            className={
              value === n
                ? "rounded-sm border border-accent bg-accentSoft px-2 py-1 text-small text-accent"
                : "rounded-sm border border-line bg-surface px-2 py-1 text-small text-muted transition hover:border-lineStrong hover:text-ink"
            }
          >
            ¥{formatAmount(n)}
          </button>
        ))}
        {value != null ? (
          <button
            type="button"
            onClick={() => {
              setText("");
              onChange(null);
            }}
            className="rounded-sm px-2 py-1 text-small text-faint transition hover:text-danger"
          >
            清空
          </button>
        ) : null}
      </div>

      <p className="mt-2 text-small text-faint">
        {budgetHint(value, type, travelerCount)}
      </p>
    </div>
  );
}
