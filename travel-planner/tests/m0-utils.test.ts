import { describe, it, expect } from "vitest";
import {
  isValidDate,
  isValidTime,
  addDays,
  diffDays,
  tripDays,
  enumerateDates,
  formatDateCN,
  formatDateRange,
  weekdayCN,
  timeToMinutes,
  minutesToTime,
  formatDuration,
  normalizeName,
  overlaps,
  safeJson,
} from "@/lib/utils";

describe("M0 · 日期校验", () => {
  it("接受合法日期", () => {
    expect(isValidDate("2026-04-01")).toBe(true);
    expect(isValidDate("2028-02-29")).toBe(true);
  });

  it("拒绝不存在的日期与错误格式", () => {
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("2026-4-1")).toBe(false);
    expect(isValidDate("")).toBe(false);
    expect(isValidDate(null)).toBe(false);
  });
});

describe("M0 · 日期运算（UTC 纯日期，不受时区影响）", () => {
  it("跨月加天", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-04-30", 1)).toBe("2026-05-01");
  });

  it("跨年加天", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("闰年 2 月", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("天数差与含首尾天数", () => {
    expect(diffDays("2026-04-01", "2026-04-05")).toBe(4);
    expect(tripDays("2026-04-01", "2026-04-05")).toBe(5);
    expect(tripDays("2026-04-01", "2026-04-01")).toBe(1);
  });

  it("枚举日期区间", () => {
    expect(enumerateDates("2026-04-01", "2026-04-03")).toEqual([
      "2026-04-01",
      "2026-04-02",
      "2026-04-03",
    ]);
  });

  it("结束早于开始时返回空", () => {
    expect(enumerateDates("2026-04-05", "2026-04-01")).toEqual([]);
  });

  it("格式化与星期", () => {
    expect(formatDateCN("2026-04-01")).toBe("4月1日");
    expect(formatDateCN("2026-04-01", true)).toBe("2026年4月1日");
    expect(formatDateRange("2026-04-01", "2026-04-05")).toBe(
      "2026年4月1日 — 2026年4月5日"
    );
    expect(weekdayCN("2026-04-01")).toBe("周三");
  });
});

describe("M0 · 时间与时长", () => {
  it("时间与分钟互转", () => {
    expect(timeToMinutes("09:30")).toBe(570);
    expect(timeToMinutes("00:00")).toBe(0);
    expect(minutesToTime(570)).toBe("09:30");
    expect(minutesToTime(1440)).toBe("00:00");
  });

  it("非法时间返回 null", () => {
    expect(timeToMinutes("24:00")).toBeNull();
    expect(timeToMinutes("9:5")).toBeNull();
    expect(isValidTime("23:59")).toBe(true);
  });

  it("时长文案", () => {
    expect(formatDuration(90)).toBe("1小时30分");
    expect(formatDuration(120)).toBe("2小时");
    expect(formatDuration(45)).toBe("45分钟");
    expect(formatDuration(0)).toBe("");
  });

  it("时间区间重叠", () => {
    expect(overlaps(600, 660, 630, 690)).toBe(true);
    expect(overlaps(600, 660, 660, 720)).toBe(false);
    expect(overlaps(600, 660, 540, 600)).toBe(false);
  });
});

describe("M0 · 名称归一化（去重比对基础）", () => {
  it("忽略空白与首尾空格", () => {
    expect(normalizeName("  清水寺 ")).toBe(normalizeName("清水寺"));
  });

  it("忽略中英文标点与括号", () => {
    expect(normalizeName("清水寺（京都）")).toBe(normalizeName("清水寺京都"));
    expect(normalizeName("Kiyomizu-dera")).toBe(normalizeName("Kiyomizu dera"));
  });

  it("全角转半角并统一大小写", () => {
    expect(normalizeName("ＳＵＳＨＩ")).toBe(normalizeName("sushi"));
  });

  it("不同名称不会被误判为相同", () => {
    expect(normalizeName("清水寺")).not.toBe(normalizeName("金阁寺"));
  });
});

describe("M0 · JSON 兜底", () => {
  it("损坏的 JSON 返回默认值而不是抛错", () => {
    expect(safeJson("{bad json", [])).toEqual([]);
    expect(safeJson(null, { a: 1 })).toEqual({ a: 1 });
    expect(safeJson('["x"]', [])).toEqual(["x"]);
  });
});
