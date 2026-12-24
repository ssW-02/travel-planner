// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";

import LandingPage from "@/app/page";
import { AuthAside } from "@/components/auth-form";
import { HomeSidebar } from "@/components/home-sidebar";
import { LoomMark } from "@/components/loom-mark";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({}),
  usePathname: () => "/",
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

import { api } from "@/lib/client";

beforeEach(() => {
  cleanup();
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockImplementation((url: string) =>
    Promise.resolve(url.includes("auth/me") ? { id: "u1", username: "tester", displayName: "tester" } : [])
  );
});

afterEach(() => cleanup());

describe("TripLoom 品牌", () => {
  it("落地页左上角显示 TripLoom + 织机 logo，旧名不再出现", () => {
    const { container } = render(<LandingPage />);
    const brand = screen.getByRole("link", { name: "TripLoom" });
    expect(brand).toHaveAttribute("href", "/trips");
    expect(brand.querySelector("[data-loom-mark]")).not.toBeNull();
    expect(screen.queryByText("旅行计划助手")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("旅行计划助手");
  });

  it("登录/注册左侧海报栏同样使用 TripLoom + 织机 logo", () => {
    const { container } = render(<AuthAside />);
    const brand = screen.getByRole("link", { name: "TripLoom" });
    expect(brand).toHaveAttribute("href", "/");
    expect(brand.querySelector("[data-loom-mark]")).not.toBeNull();
    expect(container.textContent).not.toContain("旅行计划助手");
  });

  it("首页侧栏品牌区同样使用 TripLoom + 织机 logo", () => {
    const { container } = render(
      <HomeSidebar
        groups={[]}
        travels={[]}
        totalCount={0}
        ungroupedCount={0}
        selectedGroupId={null}
        onSelect={vi.fn()}
        onCreateGroup={vi.fn()}
        onEditGroup={vi.fn()}
        onCreateTravel={vi.fn()}
        onOpenSettings={vi.fn()}
        dateLabel="12月24日"
      />
    );
    expect(screen.getByText("TripLoom")).toBeInTheDocument();
    expect(container.querySelector("[data-loom-mark]")).not.toBeNull();
    expect(container.textContent).not.toContain("旅行计划助手");
  });

  it("织机 logo 由机架、经线和横穿的梭子构成（loom 意象）", () => {
    const { container } = render(<LoomMark size={20} />);
    const svg = container.querySelector("svg[data-loom-mark]");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("width", "20");
    // 三条 path：顶梁 + 立柱、两条经线
    expect(svg!.querySelectorAll("path").length).toBe(3);
    // 一条实心 rect：梭子（纬线）
    const shuttle = svg!.querySelector("rect");
    expect(shuttle).not.toBeNull();
    expect(shuttle).toHaveAttribute("fill", "currentColor");
    expect(shuttle).toHaveAttribute("rx");
  });
});
