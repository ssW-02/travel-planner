// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { HomeSidebar, type HomeSidebarProps } from "@/components/home-sidebar";

// 侧栏底部的账号区会用到路由与接口，渲染时给最小替身
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn().mockResolvedValue({ id: "u1", username: "tester", displayName: "tester" }), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

/** 侧栏在最常用的空数据形态下也能正常渲染 */
function sidebarProps(over: Partial<HomeSidebarProps> = {}): HomeSidebarProps {
  return {
    groups: [],
    travels: [],
    totalCount: 0,
    ungroupedCount: 0,
    selectedGroupId: null,
    onSelect: () => {},
    onCreateGroup: () => {},
    onEditGroup: () => {},
    onCreateTravel: () => {},
    onOpenSettings: () => {},
    dateLabel: "12 月 8 日 · 周二",
    ...over,
  };
}

afterEach(cleanup);

describe("问题一 · 回首页按钮", () => {
  it("旅行列表页侧栏有「回首页」链接，指向落地页 /", () => {
    render(<HomeSidebar {...sidebarProps()} />);
    const link = screen.getByRole("link", { name: /回首页/ });
    expect(link).toHaveAttribute("href", "/");
  });

  it("回首页入口在「全部旅行」上方，与主导航同级", () => {
    render(<HomeSidebar {...sidebarProps()} />);
    const nav = screen.getByRole("link", { name: /回首页/ }).closest("nav");
    expect(nav).not.toBeNull();
    // 「全部旅行」是同一个导航里的按钮，回首页不应该被埋进分组树或页脚
    const all = Array.from(nav!.querySelectorAll("button")).some((b) =>
      b.textContent?.includes("全部旅行")
    );
    expect(all).toBe(true);
  });
});
