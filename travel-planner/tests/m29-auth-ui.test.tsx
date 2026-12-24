// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";
import { AccountMenu } from "@/components/account-menu";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({}),
  usePathname: () => "/login",
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

import { api } from "@/lib/client";

beforeEach(() => {
  cleanup();
  replace.mockReset();
  refresh.mockReset();
  vi.mocked(api.get).mockReset();
  vi.mocked(api.post).mockReset();
});

afterEach(() => cleanup());

describe("登录页", () => {
  it("有用户名和密码两个字段，提交后调用登录接口", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ user: { username: "alice" } });
    render(<LoginPage />);

    expect(screen.getByRole("heading", { name: "登录" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([
      "/api/auth/login",
      { username: "alice", password: "password-123" },
    ]);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("密码错误时把中文错误显示在表单里，而不是静默失败", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error("用户名或密码不正确"));
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "wrong-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("用户名或密码不正确");
    expect(replace).not.toHaveBeenCalled();
  });

  it("页面上有去注册的入口", () => {
    render(<LoginPage />);
    expect(screen.getByRole("link", { name: "注册一个" })).toHaveAttribute("href", "/register");
  });
});

describe("注册页", () => {
  it("两次密码不一致时本地就拦住，不打扰接口", async () => {
    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "newbie" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "password-123" } });
    fireEvent.change(screen.getByLabelText("确认密码"), { target: { value: "password-456" } });
    fireEvent.click(screen.getByRole("button", { name: "创建账号" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("两次输入的密码不一致");
    expect(api.post).not.toHaveBeenCalled();
  });

  it("填写一致时调用注册接口并跳转", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ user: { username: "newbie" }, claimed: 0 });
    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "newbie" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "password-123" } });
    fireEvent.change(screen.getByLabelText("确认密码"), { target: { value: "password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "创建账号" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0][0]).toBe("/api/auth/register");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });
});

describe("侧栏账号区", () => {
  it("显示当前用户，并提供退出登录", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ id: "u1", username: "alice", displayName: "Alice" });
    vi.mocked(api.post).mockResolvedValueOnce({ signedOut: true });
    render(<AccountMenu />);

    expect(await screen.findByText("Alice")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "退出登录" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/auth/logout"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });
});

describe("海报栏文案", () => {
  it("不再出现「只属于自己」与「数据按账号隔离」两句话", () => {
    // 这两句与分享/协作功能的产品方向冲突，2026-12 按需求删除；
    // 断言它们不复存在，防止哪次重构又把旧文案带回来。
    const { container } = render(<LoginPage />);

    expect(container.textContent).not.toContain("只属于自己");
    expect(container.textContent).not.toContain("数据按账号隔离");
    expect(container.textContent).not.toContain("本地优先");
    // 海报主标题保留，删文案不等于删版式
    expect(container.textContent).toContain("your own.");
  });

  it("注册页海报栏同样不再出现这两句话", () => {
    const { container } = render(<RegisterPage />);

    expect(container.textContent).not.toContain("只属于自己");
    expect(container.textContent).not.toContain("数据按账号隔离");
  });
});

describe("路由守卫", () => {
  it("middleware 放行登录/注册，其余未带会话的请求跳登录页或 401", async () => {
    const { middleware } = await import("@/middleware");
    const { NextRequest } = await import("next/server");

    const pub = middleware(new NextRequest("http://localhost/login"));
    expect(pub.status).toBe(200);

    const page = middleware(new NextRequest("http://localhost/trips"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toContain("/login?next=%2Ftrips");

    const apiReq = middleware(new NextRequest("http://localhost/api/travels"));
    expect(apiReq.status).toBe(401);

    const authed = middleware(
      new NextRequest("http://localhost/trips", { headers: { cookie: "tp_session=abc" } })
    );
    expect(authed.status).toBe(200);
  });
});
