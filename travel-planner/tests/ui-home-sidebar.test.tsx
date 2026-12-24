// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HomeSidebar, UNGROUPED_ID, type HomeSidebarProps } from "@/components/home-sidebar";
import type { HomeTravelItem, TravelGroupItem } from "@/lib/types";

// 侧栏底部的账号区会用到路由与接口，渲染时给最小替身
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn().mockResolvedValue({ id: "u1", username: "tester", displayName: "tester" }), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

afterEach(() => cleanup());

function group(over: Partial<TravelGroupItem> = {}): TravelGroupItem {
  return {
    id: "g1",
    name: "日本",
    icon: "plane",
    sortOrder: 0,
    travelCount: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

function travel(over: Partial<HomeTravelItem> = {}): HomeTravelItem {
  return {
    id: "t1",
    name: "京都五日",
    destination: "日本·京都",
    startDate: "2026-04-01",
    endDate: "2026-04-05",
    travelerCount: 2,
    groupId: "g1",
    sourceCount: 3,
    resourceCount: 12,
    hasActiveItinerary: true,
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

const TRAVELS: HomeTravelItem[] = [
  travel({ id: "t1", name: "京都五日", groupId: "g1" }),
  travel({ id: "t2", name: "大阪三日", destination: "日本·大阪", groupId: "g1", hasActiveItinerary: false }),
  travel({ id: "t3", name: "曼谷清迈", destination: "泰国", groupId: "g2" }),
  travel({ id: "t4", name: "待归类", destination: "国内", groupId: null }),
];

function props(over: Partial<HomeSidebarProps> = {}): HomeSidebarProps {
  return {
    groups: [
      group(),
      group({ id: "g2", name: "东南亚", icon: "palmtree", travelCount: 0 }),
    ],
    travels: TRAVELS,
    totalCount: 4,
    ungroupedCount: 0,
    selectedGroupId: null,
    onSelect: vi.fn(),
    onCreateGroup: vi.fn(),
    onEditGroup: vi.fn(),
    onCreateTravel: vi.fn(),
    onOpenSettings: vi.fn(),
    dateLabel: "12 月 3 日 · 星期四",
    ...over,
  };
}

describe("问题二 · 首页左侧导航", () => {
  it("显示品牌、问候语和日期", () => {
    render(<HomeSidebar {...props()} />);
    expect(screen.getByText("TripLoom")).toBeInTheDocument();
    // 侧栏是时间问候：上午好 / 下午好 / 晚上好，跟随本机时间
    expect(screen.getByText(/^(上午好|下午好|晚上好)$/)).toBeInTheDocument();
    expect(screen.getByText("12 月 3 日 · 星期四")).toBeInTheDocument();
  });

  it("「全部旅行」带总数并默认选中", () => {
    render(<HomeSidebar {...props()} />);
    const all = screen.getByRole("button", { name: /全部旅行/ });
    expect(all).toHaveAttribute("aria-current", "page");
    expect(all).toHaveTextContent("4");
  });

  it("列出用户自命名的分组及数量", () => {
    render(<HomeSidebar {...props()} />);
    expect(screen.getByRole("button", { name: /^日本/ })).toHaveTextContent("2");
    // 数量按实际旅行算：分组 DTO 里的 travelCount 是 0，但确实有 1 个旅行在里面
    expect(screen.getByRole("button", { name: /^东南亚/ })).toHaveTextContent("1");
  });

  it("点击分组会回传分组 id，点击全部回传 null", () => {
    const p = props({ selectedGroupId: "g1" });
    render(<HomeSidebar {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /^东南亚/ }));
    expect(p.onSelect).toHaveBeenCalledWith("g2");

    fireEvent.click(screen.getByRole("button", { name: /全部旅行/ }));
    expect(p.onSelect).toHaveBeenCalledWith(null);
  });

  it("有未分组旅行时显示未分组入口", () => {
    const p = props({ ungroupedCount: 1 });
    render(<HomeSidebar {...p} />);
    const ungrouped = screen.getByRole("button", { name: /未分组/ });
    expect(ungrouped).toHaveTextContent("1");
    fireEvent.click(ungrouped);
    expect(p.onSelect).toHaveBeenCalledWith(UNGROUPED_ID);
  });

  it("没有未分组旅行时不显示该入口", () => {
    render(<HomeSidebar {...props()} />);
    expect(screen.queryByRole("button", { name: /未分组/ })).toBeNull();
  });

  it("顶部和底部都能新建分组，底部能新建旅行", () => {
    const p = props();
    render(<HomeSidebar {...p} />);
    const newGroups = screen.getAllByRole("button", { name: /新建分组/ });
    expect(newGroups.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(newGroups[0]);
    expect(p.onCreateGroup).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /新建旅行/ }));
    expect(p.onCreateTravel).toHaveBeenCalledTimes(1);
  });

  it("编辑分组按钮回传该分组，且不会触发展开", () => {
    const p = props();
    render(<HomeSidebar {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "编辑分组 日本" }));
    expect(p.onEditGroup).toHaveBeenCalledWith(expect.objectContaining({ id: "g1" }));
    expect(p.onSelect).not.toHaveBeenCalled();
  });

  it("没有分组时给出引导文案", () => {
    render(<HomeSidebar {...props({ groups: [] })} />);
    expect(screen.getByText(/还没有分组/)).toBeInTheDocument();
  });
});

describe("问题二 · 分组像文件夹一样展开", () => {
  it("默认收起：看不到组里的旅行", () => {
    render(<HomeSidebar {...props()} />);
    const folder = screen.getByRole("button", { name: /^日本/ });
    expect(folder).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /京都五日/ })).toBeNull();
  });

  it("点击分组展开，列出组内旅行并链接到旅行页", () => {
    render(<HomeSidebar {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: /^日本/ }));

    expect(screen.getByRole("button", { name: /^日本/ })).toHaveAttribute("aria-expanded", "true");
    const kyoto = screen.getByRole("link", { name: /京都五日/ });
    expect(kyoto).toHaveAttribute("href", "/travels/t1");
    // 只展开这一组，另一组的旅行不出现
    expect(screen.queryByRole("link", { name: /曼谷清迈/ })).toBeNull();
  });

  it("再次点击收起", () => {
    render(<HomeSidebar {...props()} />);
    const folder = screen.getByRole("button", { name: /^日本/ });
    fireEvent.click(folder);
    expect(screen.getByRole("link", { name: /京都五日/ })).toBeInTheDocument();
    fireEvent.click(folder);
    expect(screen.queryByRole("link", { name: /京都五日/ })).toBeNull();
  });

  it("展开内容带日期与「有行程」标记", () => {
    render(<HomeSidebar {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: /^日本/ }));
    const kyoto = screen.getByRole("link", { name: /京都五日/ });
    expect(kyoto).toHaveTextContent("有行程");
    expect(kyoto).toHaveTextContent("日本·京都");
    expect(screen.getByRole("link", { name: /大阪三日/ })).not.toHaveTextContent("有行程");
  });

  it("点击分组同时把该组选中，右侧跟着过滤", () => {
    const p = props();
    render(<HomeSidebar {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /^东南亚/ }));
    expect(p.onSelect).toHaveBeenCalledWith("g2");
  });

  it("空分组展开后给出提示", () => {
    render(<HomeSidebar {...props({ travels: [] })} />);
    fireEvent.click(screen.getByRole("button", { name: /^东南亚/ }));
    expect(screen.getByText("这个分组还没有旅行")).toBeInTheDocument();
  });

  it("未分组文件夹也能展开", () => {
    render(<HomeSidebar {...props({ ungroupedCount: 1 })} />);
    fireEvent.click(screen.getByRole("button", { name: /未分组/ }));
    expect(screen.getByRole("link", { name: /待归类/ })).toHaveAttribute("href", "/travels/t4");
  });

  it("从右侧选中分组时，左侧自动展开它", () => {
    const { rerender } = render(<HomeSidebar {...props()} />);
    expect(screen.queryByRole("link", { name: /京都五日/ })).toBeNull();

    rerender(<HomeSidebar {...props({ selectedGroupId: "g1" })} />);
    expect(screen.getByRole("button", { name: /^日本/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /京都五日/ })).toBeInTheDocument();
  });
});
