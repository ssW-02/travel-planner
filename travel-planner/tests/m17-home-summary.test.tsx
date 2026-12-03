// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  UNGROUPED_GROUP_ID,
  filterTravelsForGroup,
  summarizeTravels,
} from "@/lib/home-summary";
import { HomeSummaryCards } from "@/components/home-summary-cards";

/**
 * 问题三：首页每组展示的汇总数据要是这一组自己的数，
 * 而不是全部旅行的汇总量；组内也不需要「分组」这一项。
 */

afterEach(() => cleanup());

const TRAVELS = [
  { id: "t1", groupId: "g1", hasActiveItinerary: true },
  { id: "t2", groupId: "g1", hasActiveItinerary: false },
  { id: "t3", groupId: "g1", hasActiveItinerary: true },
  { id: "t4", groupId: "g2", hasActiveItinerary: false },
  { id: "t5", groupId: null, hasActiveItinerary: false },
];

describe("问题三 · 汇总口径", () => {
  it("全部旅行时统计全部", () => {
    expect(summarizeTravels(TRAVELS)).toEqual({ total: 5, planned: 2, pending: 3 });
  });

  it("按分组筛选后再统计，只算该组", () => {
    const g1 = filterTravelsForGroup(TRAVELS, "g1");
    expect(g1.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(summarizeTravels(g1)).toEqual({ total: 3, planned: 2, pending: 1 });
  });

  it("另一组的数不会被混进来", () => {
    const g2 = filterTravelsForGroup(TRAVELS, "g2");
    expect(summarizeTravels(g2)).toEqual({ total: 1, planned: 0, pending: 1 });
  });

  it("未分组视角只算没归组的", () => {
    const un = filterTravelsForGroup(TRAVELS, UNGROUPED_GROUP_ID);
    expect(un.map((t) => t.id)).toEqual(["t5"]);
  });

  it("空分组统计出全 0，而不是显示全局数据", () => {
    expect(summarizeTravels(filterTravelsForGroup(TRAVELS, "g-empty"))).toEqual({
      total: 0,
      planned: 0,
      pending: 0,
    });
  });

  it("缺 hasActiveItinerary 字段时按未规划算，不会算成 NaN", () => {
    expect(summarizeTravels([{}, { hasActiveItinerary: true }])).toEqual({
      total: 2,
      planned: 1,
      pending: 1,
    });
  });
});

describe("问题三 · 汇总卡片", () => {
  it("全部旅行视角有四项，包含「分组」", () => {
    render(
      <HomeSummaryCards summary={{ total: 5, planned: 2, pending: 3 }} groupCount={4} showGroupCard />
    );
    expect(screen.getByText("旅行总数")).toBeInTheDocument();
    expect(screen.getByText("已有行程")).toBeInTheDocument();
    expect(screen.getByText("分组")).toBeInTheDocument();
    expect(screen.getByText("待规划")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("分组视角只有三项，「分组」这一项被去掉", () => {
    render(
      <HomeSummaryCards
        summary={{ total: 3, planned: 2, pending: 1 }}
        groupCount={2}
        showGroupCard={false}
      />
    );
    expect(screen.getByText("旅行总数")).toBeInTheDocument();
    expect(screen.getByText("已有行程")).toBeInTheDocument();
    expect(screen.getByText("待规划")).toBeInTheDocument();
    expect(screen.queryByText("分组")).toBeNull();
    // 显示的是这一组的数，不是全局的 5
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.queryByText("5")).toBeNull();
  });

  it("组内一个旅行都没有时，三项都显示 0", () => {
    render(
      <HomeSummaryCards
        summary={{ total: 0, planned: 0, pending: 0 }}
        groupCount={1}
        showGroupCard={false}
      />
    );
    expect(screen.getAllByText("0")).toHaveLength(3);
  });
});
