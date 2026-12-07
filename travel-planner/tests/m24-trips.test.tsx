// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";

import TripsPage from "@/app/trips/page";

const root = path.resolve(__dirname, "..");

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ id: "t1" }),
  usePathname: () => "/trips",
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

import { api } from "@/lib/client";

beforeEach(() => {
  cleanup();
  vi.mocked(api.get).mockResolvedValue({ groups: [], travels: [] });
});

afterEach(() => cleanup());

describe("问题二 · 旅行列表页还原", () => {
  it("大标题直接落在页面上，不再有背景图", async () => {
    const { container } = render(<TripsPage />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent?.replace(/\s+/g, " ").trim()).toBe("Go wherever you like");
    expect(h1.className).toContain("text-hero");
    // 主视觉区块里没有任何图片，也没有压字的玻璃面板
    const hero = container.querySelector("section");
    expect(hero).not.toBeNull();
    expect(hero?.querySelector("img")).toBeNull();
    expect(hero?.querySelector(".glass")).toBeNull();
  });

  it("标题区仍然有眉标、说明和「新建旅行」入口", async () => {
    render(<TripsPage />);
    expect(screen.getByText("本地旅行计划工作台")).toBeInTheDocument();
    expect(
      screen.getByText("把零散的攻略整理成一份可以持续修改、维护和更新的计划。")
    ).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /新建旅行/ });
    expect(links.some((l) => l.getAttribute("href") === "/travels/new")).toBe(true);
  });

  it("左侧栏与页面的其余部分保持原样：全部旅行、分组、统计卡都在", async () => {
    render(<TripsPage />);
    expect(screen.getByRole("button", { name: /全部旅行/ })).toBeInTheDocument();
    expect(screen.getAllByText("分组").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "新建分组" }).length).toBeGreaterThan(0);
    expect(await screen.findByText("旅行总数")).toBeInTheDocument();
    expect(screen.getByText("已有行程")).toBeInTheDocument();
    expect(screen.getByText("待规划")).toBeInTheDocument();
  });

  it("源码层面不再引用 Hero 封面图", () => {
    const src = fs.readFileSync(path.join(root, "app/trips/page.tsx"), "utf8");
    expect(src).not.toContain("HERO_COVER");
    expect(src).not.toContain("heroCoverFor");
    expect(src).not.toContain("bg-paperDeep");
  });
});
