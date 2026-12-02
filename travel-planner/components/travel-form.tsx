"use client";

import { useState } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { PREFERENCE_OPTIONS, TRAVEL_PACES } from "@/lib/constants";
import { cn, tripDays } from "@/lib/utils";

export type TravelFormValues = {
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelerCount: number;
  budget: number | null;
  budgetType: "total" | "per_person" | null;
  preferences: string[];
  travelPace: "relaxed" | "normal" | "packed" | null;
  specialRequirements: string | null;
};

const emptyValues: TravelFormValues = {
  name: "",
  destination: "",
  startDate: "",
  endDate: "",
  travelerCount: 2,
  budget: null,
  budgetType: "total",
  preferences: [],
  travelPace: null,
  specialRequirements: null,
};

export function TravelForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Partial<TravelFormValues>;
  submitLabel: string;
  onSubmit: (values: TravelFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState<TravelFormValues>({ ...emptyValues, ...initial });
  const [budgetText, setBudgetText] = useState(
    initial?.budget != null ? String(initial.budget) : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof TravelFormValues>(key: K, value: TravelFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function togglePreference(p: string) {
    setValues((v) => ({
      ...v,
      preferences: v.preferences.includes(p)
        ? v.preferences.filter((x) => x !== p)
        : [...v.preferences, p],
    }));
  }

  const days =
    values.startDate && values.endDate && values.endDate >= values.startDate
      ? tripDays(values.startDate, values.endDate)
      : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!values.name.trim()) return setError("请填写旅行名称");
    if (!values.destination.trim()) return setError("请填写目的地");
    if (!values.startDate || !values.endDate) return setError("请选择出行日期");
    if (values.endDate < values.startDate) return setError("结束日期不能早于开始日期");

    setSaving(true);
    try {
      await onSubmit({
        ...values,
        name: values.name.trim(),
        destination: values.destination.trim(),
        budget: budgetText.trim() === "" ? null : Number(budgetText),
        specialRequirements: values.specialRequirements?.trim() || null,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="旅行名称" required hint="例如：日本关西 5 日游">
          <Input
            value={values.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="给这次旅行起个名字"
          />
        </Field>
        <Field label="目的地" required hint="国家、城市，或多个目的地">
          <Input
            value={values.destination}
            onChange={(e) => set("destination", e.target.value)}
            placeholder="例如：日本·大阪 / 京都"
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="开始日期" required>
          <Input
            type="date"
            value={values.startDate}
            onChange={(e) => set("startDate", e.target.value)}
          />
        </Field>
        <Field label="结束日期" required>
          <Input
            type="date"
            value={values.endDate}
            onChange={(e) => set("endDate", e.target.value)}
          />
        </Field>
        <Field label="出行人数" required>
          <Input
            type="number"
            min={1}
            max={99}
            value={values.travelerCount}
            onChange={(e) => set("travelerCount", Number(e.target.value))}
          />
        </Field>
      </div>

      {days > 0 ? (
        <p className="-mt-1 text-[12px] text-muted">
          共 {days} 天，将按日期生成每日行程。
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="预算（可选）" hint="留空表示暂不确定">
          <div className="flex gap-2">
            <Input
              type="number"
              min={0}
              value={budgetText}
              onChange={(e) => setBudgetText(e.target.value)}
              placeholder="例如 12000"
            />
            <Select
              className="w-[112px] shrink-0"
              value={values.budgetType ?? "total"}
              onChange={(e) => set("budgetType", e.target.value as "total" | "per_person")}
            >
              <option value="total">总预算</option>
              <option value="per_person">人均</option>
            </Select>
          </div>
        </Field>
        <Field label="行程节奏（可选）">
          <Select
            value={values.travelPace ?? ""}
            onChange={(e) =>
              set("travelPace", (e.target.value || null) as TravelFormValues["travelPace"])
            }
          >
            <option value="">不指定</option>
            {TRAVEL_PACES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label="旅行偏好（可选，可多选）">
        <div className="flex flex-wrap gap-2">
          {PREFERENCE_OPTIONS.map((p) => {
            const active = values.preferences.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => togglePreference(p)}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-[12px] transition",
                  active
                    ? "border-[#9dc0e2] bg-accentSoft text-accent"
                    : "border-line bg-white text-muted hover:border-[#d8d5cc]"
                )}
              >
                {p}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="特殊需求（可选）">
        <Textarea
          value={values.specialRequirements ?? ""}
          onChange={(e) => set("specialRequirements", e.target.value)}
          placeholder="例如：不吃生食、带老人同行、需要无障碍通道"
        />
      </Field>

      {error ? (
        <div className="rounded-lg border border-[#f0c4c4] bg-dangerSoft px-3 py-2 text-[12px] text-danger">
          {error}
        </div>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
