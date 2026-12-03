/** 金额解析与展示：预算栏只收整数元，展示时带千分位。 */

export type BudgetType = "total" | "per_person";

/** 允许用户输入 "12,000" / "¥12000" / "12000元"，最终统一成整数元 */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  }
  const cleaned = raw.replace(/[¥￥,，\s元]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/** 千分位展示；null/非法返回空串，方便直接塞进输入框 */
export function formatAmount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "";
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * 把预算换算成总额与人均两个口径，用于输入框下方的提示。
 * 人数至少按 1 算，避免除零。
 */
export function splitBudget(
  amount: number | null | undefined,
  type: BudgetType,
  travelerCount: number
): { total: number | null; perPerson: number | null } {
  if (amount == null || !Number.isFinite(amount) || amount < 0) {
    return { total: null, perPerson: null };
  }
  const people = Math.max(1, Math.round(travelerCount || 1));
  if (type === "per_person") {
    return { total: Math.round(amount * people), perPerson: Math.round(amount) };
  }
  return { total: Math.round(amount), perPerson: Math.round(amount / people) };
}

/** 输入框下方的口语化说明 */
export function budgetHint(
  amount: number | null | undefined,
  type: BudgetType,
  travelerCount: number
): string {
  const { total, perPerson } = splitBudget(amount, type, travelerCount);
  if (total == null || perPerson == null) return "留空表示暂不确定，之后随时可以补。";
  if (type === "per_person") {
    return `按 ${Math.max(1, travelerCount)} 人算，合计约 ¥${formatAmount(total)}`;
  }
  return `人均约 ¥${formatAmount(perPerson)}`;
}
