import { describe, it, expect } from "vitest";
import { budgetHint, formatAmount, parseAmount, splitBudget } from "@/lib/money";

describe("问题七 · 金额解析", () => {
  it("纯数字直接通过", () => {
    expect(parseAmount("12000")).toBe(12000);
    expect(parseAmount("0")).toBe(0);
  });

  it("带千分位、货币符号、单位都能识别", () => {
    expect(parseAmount("12,000")).toBe(12000);
    expect(parseAmount("¥12000")).toBe(12000);
    expect(parseAmount("12,000 元")).toBe(12000);
    expect(parseAmount("￥8，000")).toBe(8000);
  });

  it("小数四舍五入到整元", () => {
    expect(parseAmount("12000.4")).toBe(12000);
    expect(parseAmount("12000.6")).toBe(12001);
  });

  it("空值与非法输入返回 null，不写进表单", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("   ")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-100")).toBeNull();
    expect(parseAmount(null)).toBeNull();
  });

  it("数字类型的入参也能用", () => {
    expect(parseAmount(12000.7)).toBe(12001);
    expect(parseAmount(Number.NaN)).toBeNull();
  });
});

describe("问题七 · 金额展示", () => {
  it("按千分位格式化", () => {
    expect(formatAmount(12000)).toBe("12,000");
    expect(formatAmount(1234567)).toBe("1,234,567");
    expect(formatAmount(0)).toBe("0");
  });

  it("空值展示为空串，便于直接放进输入框", () => {
    expect(formatAmount(null)).toBe("");
    expect(formatAmount(undefined)).toBe("");
  });
});

describe("问题七 · 总额与人均换算", () => {
  it("总额口径换算出人均", () => {
    expect(splitBudget(12000, "total", 2)).toEqual({ total: 12000, perPerson: 6000 });
  });

  it("人均口径换算出总额", () => {
    expect(splitBudget(6000, "per_person", 2)).toEqual({ total: 12000, perPerson: 6000 });
  });

  it("人数为 0 时按 1 人算，不出现除零", () => {
    expect(splitBudget(8000, "total", 0)).toEqual({ total: 8000, perPerson: 8000 });
  });

  it("两种口径的提示文案都给出对方金额", () => {
    expect(budgetHint(12000, "total", 2)).toBe("人均约 ¥6,000");
    expect(budgetHint(6000, "per_person", 2)).toBe("按 2 人算，合计约 ¥12,000");
  });

  it("没填预算时给引导而不是 0", () => {
    expect(budgetHint(null, "total", 2)).toMatch(/留空/);
  });
});
