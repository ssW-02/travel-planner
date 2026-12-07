// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { GREETING_LEAD, GREETING_REST, Greeting } from "@/components/greeting";
import { HomeSidebar, type HomeSidebarProps } from "@/components/home-sidebar";

afterEach(() => cleanup());

const root = path.resolve(__dirname, "..");

/** 问候语由「Go」和「wherever you like」两个节点拼成，按整行文本匹配 */
function greetingLine(content: string, element: Element | null): boolean {
  return element?.textContent === "Go wherever you like";
}

function sidebarProps(): HomeSidebarProps {
  return {
    groups: [],
    travels: [],
    totalCount: 0,
    ungroupedCount: 0,
    selectedGroupId: null,
    onSelect: () => undefined,
    onCreateGroup: () => undefined,
    onEditGroup: () => undefined,
    onCreateTravel: () => undefined,
    onOpenSettings: () => undefined,
    dateLabel: "12 月 7 日 · 星期一",
  };
}

describe("问题一 · 首页问候语", () => {
  it("文案固定为 Go wherever you like，只有 Go 加粗", () => {
    render(<Greeting />);
    const lead = screen.getByText(GREETING_LEAD);
    const rest = screen.getByText(GREETING_REST);
    expect(lead.tagName).toBe("STRONG");
    expect(lead).toHaveTextContent("Go");
    expect(rest).toHaveTextContent("wherever you like");
    expect(rest.tagName).toBe("SPAN");
    expect(rest.className).not.toContain("font-bold");
    expect(rest.className).not.toContain("font-semibold");
  });

  it("侧栏显示新问候语，不再随时间变化", () => {
    render(<HomeSidebar {...sidebarProps()} />);
    expect(screen.getByText(greetingLine)).toBeInTheDocument();
    expect(screen.getByText(GREETING_LEAD).tagName).toBe("STRONG");
    for (const old of ["早上好", "中午好", "下午好", "晚上好", "夜深了"]) {
      expect(screen.queryByText(old)).not.toBeInTheDocument();
    }
  });

  it("侧栏属性里不再有按时间算出来的 greeting", () => {
    const src = fs.readFileSync(path.join(root, "components/home-sidebar.tsx"), "utf8");
    expect(src).not.toMatch(/\bgreeting: string/);
  });

  it("旅行列表页 Hero 标题用同一句问候语，不再调用时间问候函数", () => {
    const src = fs.readFileSync(path.join(root, "app/trips/page.tsx"), "utf8");
    expect(src).toContain("<Greeting");
    expect(src).not.toContain("greetingOf");
    for (const old of ["早上好", "中午好", "下午好", "晚上好", "夜深了", "去哪里出发"]) {
      expect(src, `首页不应再出现「${old}」`).not.toContain(old);
    }
  });
});
