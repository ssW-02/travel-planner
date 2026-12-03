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
        <div className="flex min-w-0 flex-1 items-center rounded-xl border border-lineStrong bg-white px-3 transition focus-within:border-accent focus-within:ring-4 focus-within:ring-accentSoft">
          <span className="mr-1 shrink-0 text-[17px] text-faint">¥</span>
          <input
            ref={inputRef}
            aria-label="预算金额"
            inputMode="numeric"
            value={text}
            placeholder="例如 12000"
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
            className="h-10 w-full bg-transparent text-[17px] tabular-nums text-ink outline-none placeholder:text-[#a6ada4]"
          />
          <span className="ml-1 shrink-0 text-[14px] text-faint">元</span>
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

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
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
                ? "rounded-lg border border-accent bg-accentSoft px-2.5 py-1 text-[14px] text-accent"
                : "rounded-lg border border-line bg-white px-2.5 py-1 text-[14px] text-muted transition hover:border-[#c6d2c9] hover:text-ink"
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
            className="rounded-lg px-2 py-1 text-[14px] text-faint transition hover:text-danger"
          >
            清空
          </button>
        ) : null}
      </div>

      <p className="mt-1.5 text-[14px] leading-5 text-faint">
        {budgetHint(value, type, travelerCount)}
      </p>
    </div>
  );
}
