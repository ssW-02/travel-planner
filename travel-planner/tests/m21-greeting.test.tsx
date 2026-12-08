// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { GREETING_LEAD, GREETING_REST, Greeting } from "@/components/greeting";
import { greetingOf } from "@/lib/greeting";
import { HomeSidebar, type HomeSidebarProps } from "@/components/home-sidebar";

// 侧栏底部的账号区会用到路由与接口，渲染时给最小替身
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn().mockResolvedValue({ id: "u1", username: "tester", displayName: "tester" }), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const root = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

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

describe("问题二 · 侧栏招呼语回到时间问候", () => {
  it("按小时分三档：上午好 / 下午好 / 晚上好", () => {
    const at = (hour: number) => greetingOf(new Date(2026, 11, 7, hour, 30));
    expect(at(5)).toBe("上午好");
    expect(at(9)).toBe("上午好");
    expect(at(11)).toBe("上午好");
    expect(at(12)).toBe("下午好");
    expect(at(17)).toBe("下午好");
    expect(at(18)).toBe("晚上好");
    expect(at(22)).toBe("晚上好");
    // 凌晨并入「晚上好」，不出现第四种文案
    expect(at(0)).toBe("晚上好");
    expect(at(4)).toBe("晚上好");
  });

  it("侧栏显示当前时间的招呼语，不再出现 Go wherever you like", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 9, 0));
    render(<HomeSidebar {...sidebarProps()} />);
    expect(screen.getByText("上午好")).toBeInTheDocument();
    expect(screen.queryByText(/Go wherever you like/)).not.toBeInTheDocument();
    expect(screen.getByText("12 月 7 日 · 星期一")).toBeInTheDocument();
  });

  it("下午和晚上分别显示对应招呼语", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 15, 0));
    render(<HomeSidebar {...sidebarProps()} />);
    expect(screen.getByText("下午好")).toBeInTheDocument();
    cleanup();

    vi.setSystemTime(new Date(2026, 11, 7, 21, 0));
    render(<HomeSidebar {...sidebarProps()} />);
    expect(screen.getByText("晚上好")).toBeInTheDocument();
  });

  it("侧栏不再引用 Greeting 组件", () => {
    const src = read("components/home-sidebar.tsx");
    expect(src).not.toContain("<Greeting");
    expect(src).not.toContain("@/components/greeting");
    expect(src).toContain("greetingOf");
  });
});

describe("问题二 · 旅行列表页大标题保持不变", () => {
  it("大标题仍是 Go wherever you like，Go 加粗、后半句衬线斜体", () => {
    const lead = render(<Greeting leadClassName="font-bold" restClassName="accent-serif" />);
    expect(lead.container.querySelector("strong")).toHaveTextContent(GREETING_LEAD);
    expect(lead.container.querySelector("strong")?.className).toContain("font-bold");
    expect(screen.getByText(GREETING_REST).className).toContain("accent-serif");
    cleanup();

    const src = read("app/trips/page.tsx");
    expect(src).toContain("<Greeting");
    expect(src).toContain("accent-serif");
  });

  it("大标题后面不再有背景大图", () => {
    const src = read("app/trips/page.tsx");
    expect(src).not.toContain("HERO_COVER");
    expect(src).not.toContain("heroCoverFor");
    expect(src).not.toContain("trip-card__img");
  });
});
