// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import LandingPage from "@/app/page";
import { LandingSearch } from "@/components/landing-search";
import type { TravelSearchResult } from "@/lib/types";

const root = path.resolve(__dirname, "..");

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn() },
}));

import { api } from "@/lib/client";

function hit(over: Partial<TravelSearchResult["travels"][number]> = {}) {
  return {
    id: "t1",
    name: "京都五日",
    destination: "日本·京都",
    startDate: "2026-04-01",
    endDate: "2026-04-05",
    travelerCount: 2,
    coverUrl: null,
    hasActiveItinerary: false,
    ...over,
  };
}

function result(travels = [hit()]): TravelSearchResult {
  return { travels, total: travels.length, query: { destination: "京都", date: null, travelers: null } };
}

beforeEach(() => {
  cleanup();
  vi.mocked(api.get).mockReset();
});

afterEach(() => cleanup());

describe("问题一 · 落地页结构", () => {
  it("大标题是海报式衬线体，文案为 Go wherever you like", () => {
    render(<LandingPage />);
    const h1 = screen.getByRole("heading", { level: 1 });
    const text = (h1.textContent ?? "").replace(/\s+/g, " ").trim();
    expect(text).toBe("Go wherever you like");
    expect(h1.className).toContain("poster");
    // 仍属于界面字号阶梯，具体尺寸由 .poster 在海报场景放大
    expect(h1.className).toContain("text-hero");
    expect(screen.getByText("Plan your journey, your way.")).toBeInTheDocument();
  });

  it("New Trip 去新建旅行，Trips 回到旅行列表页", () => {
    render(<LandingPage />);
    expect(screen.getByRole("link", { name: "New Trip" })).toHaveAttribute("href", "/travels/new");
    expect(screen.getByRole("link", { name: "Trips" })).toHaveAttribute("href", "/trips");
  });

  it("右侧是本地航拍封面，不依赖外链", () => {
    render(<LandingPage />);
    const img = screen.getByAltText("热带海岸的航拍景色") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("/covers/landing.jpg");
    const file = path.join(root, "public", "covers", "landing.jpg");
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.statSync(file).size).toBeGreaterThan(50_000);

    // 参考图右下角带「AI生成」水印；项目里这张图是裁掉水印后重新导出的，
    // 页面上也不允许出现任何水印文案
    expect(screen.queryByText(/AI\s*生成/)).not.toBeInTheDocument();
  });

  it("搜索条有三个输入：目的地、日期、旅行人数", () => {
    render(<LandingPage />);
    const form = screen.getByRole("search", { name: "搜索旅行计划" });
    expect(form).toBeInTheDocument();
    expect(screen.getByLabelText("目的地")).toBeInTheDocument();
    expect(screen.getByLabelText("日期")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("旅行人数")).toHaveAttribute("type", "number");
    expect(screen.getByRole("button", { name: "搜索旅行计划" })).toBeInTheDocument();
  });

  it("左右布局与字号按参考海报复刻：39:61 分栏、标题溢出压照片", () => {
    render(<LandingPage />);
    const main = screen.getByRole("main");
    const sections = main.querySelectorAll(":scope > section");
    expect(sections).toHaveLength(2);
    expect(sections[0].className).toContain("lg:w-[39%]");
    expect(sections[0].className).toContain("z-10"); // 溢出的标题要盖在照片上
    expect(sections[1].className).toContain("flex-1");

    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("w-max"); // 标题按最宽行排，允许溢出面板

    // 参考海报逐像素测量：左栏 38.9%，搜索条右缘与左栏文字左边距对称
    const src = fs.readFileSync(path.join(root, "app", "page.tsx"), "utf8");
    expect(src).not.toContain("lg:w-[30%]");
    expect(src).not.toContain("lg:w-[42%]");
    expect(src).toContain("lg:right-[88px]");
    const css = fs.readFileSync(path.join(root, "app", "globals.css"), "utf8");
    // 字号在参考图换算值上收小 2 号；行距保持参考图比例 0.92
    expect(css).toMatch(/\.poster\s*\{[^}]*font-size:\s*clamp\(46px,\s*9\.2vw,\s*144px\)/s);
    expect(css).toMatch(/\.poster\s*\{[^}]*line-height:\s*0\.92/s);
    // 字体与参考图一致：海报标题用 Prata（中等对比、字幅偏宽），中文回退宋体系
    expect(css).toMatch(/\.poster\s*\{[^}]*font-family:\s*var\(--font-poster\)/s);
    const layout = fs.readFileSync(path.join(root, "app", "layout.tsx"), "utf8");
    expect(layout).toContain("Prata");
    expect(layout).toMatch(/variable:\s*"--font-poster"/);
    expect(layout).toMatch(/<html[^>]*prata\.variable/);
  });

  it("左上角有产品 logo，点击回到旅行列表页", () => {
    render(<LandingPage />);
    const logo = screen.getByRole("link", { name: "TripLoom" });
    expect(logo).toHaveAttribute("href", "/trips");
    // logo 位于左栏，且排在大标题之前
    const main = screen.getByRole("main");
    const section = main.querySelector(":scope > section");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(section).toContainElement(logo);
    expect(section).toContainElement(h1);
    expect(logo.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("问题一 · 搜索行为", () => {
  it("提交后把地点、日期、人数带给接口，并列出结果", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(result());

    render(<LandingSearch />);
    expect(screen.queryByText(/找到 \d+ 个旅行计划/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("目的地"), { target: { value: "京都" } });
    fireEvent.change(screen.getByLabelText("日期"), { target: { value: "2026-04-03" } });
    fireEvent.change(screen.getByLabelText("旅行人数"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    const url = new URL(vi.mocked(api.get).mock.calls[0][0] as string, "http://localhost");
    expect(url.pathname).toBe("/api/travels/search");
    expect(url.searchParams.get("destination")).toBe("京都");
    expect(url.searchParams.get("date")).toBe("2026-04-03");
    expect(url.searchParams.get("travelers")).toBe("2");

    expect(await screen.findByText("找到 1 个旅行计划")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /京都五日/ })).toHaveAttribute("href", "/travels/t1");
    expect(screen.getByText("2 人")).toBeInTheDocument();
  });

  it("没有输入时不往 URL 里塞空参数", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(result([]));
    render(<LandingSearch />);
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    const url = vi.mocked(api.get).mock.calls[0][0] as string;
    expect(url).toBe("/api/travels/search?");
  });

  it("没有结果时给出可行动的提示", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(result([]));
    render(<LandingSearch />);
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));
    expect(await screen.findByText(/没有找到匹配的旅行计划/)).toBeInTheDocument();
    expect(screen.queryByText(/找到 0 个/)).not.toBeInTheDocument();
  });

  it("接口报错时显示错误，而不是空白面板", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("日期格式应为 YYYY-MM-DD"));
    render(<LandingSearch />);
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));
    expect(await screen.findByText("日期格式应为 YYYY-MM-DD")).toBeInTheDocument();
    expect(screen.queryByText(/找到 \d+ 个/)).not.toBeInTheDocument();
  });

  it("结果面板可以手动关闭，关闭后还能再次搜索", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(result());
    render(<LandingSearch />);
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));
    expect(await screen.findByText("找到 1 个旅行计划")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "关闭搜索结果" }));
    expect(screen.queryByText(/找到 \d+ 个旅行计划/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /京都五日/ })).not.toBeInTheDocument();

    // 关闭只是清掉浮层，不破坏搜索条本身
    vi.mocked(api.get).mockResolvedValueOnce(result());
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));
    expect(await screen.findByText("找到 1 个旅行计划")).toBeInTheDocument();
  });

  it("错误提示也能手动关闭", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("日期格式应为 YYYY-MM-DD"));
    render(<LandingSearch />);
    fireEvent.click(screen.getByRole("button", { name: "搜索旅行计划" }));
    expect(await screen.findByText("日期格式应为 YYYY-MM-DD")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "关闭搜索结果" }));
    expect(screen.queryByText("日期格式应为 YYYY-MM-DD")).not.toBeInTheDocument();
  });
});
