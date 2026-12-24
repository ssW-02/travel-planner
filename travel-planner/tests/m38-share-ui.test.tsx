// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ShareInvites } from "@/components/share-invites";
import CollaboratorsPage from "@/app/travels/[id]/collaborators/page";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  useParams: () => ({ id: "t1" }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/travels/t1/collaborators",
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    message: vi.fn(),
  },
}));

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

import { api } from "@/lib/client";

beforeEach(() => {
  cleanup();
  refresh.mockReset();
  vi.mocked(api.get).mockReset();
  vi.mocked(api.post).mockReset();
  vi.mocked(api.del).mockReset();
});

afterEach(() => cleanup());

const invite = {
  id: "s1",
  travel: { id: "t1", name: "京都五日", destination: "京都", startDate: "2026-12-20", endDate: "2026-12-24" },
  role: "editor",
  inviter: { id: "u1", username: "owner", displayName: null },
  createdAt: "2026-12-24T00:00:00.000Z",
};

describe("ShareInvites 邀请卡片", () => {
  it("没有待处理的邀请时整块不渲染", async () => {
    vi.mocked(api.get).mockResolvedValueOnce([]);
    const { container } = render(<ShareInvites />);

    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container.querySelector('[aria-label="共享邀请"]')).not.toBeInTheDocument();
  });

  it("有邀请时展示行程名与邀请人，点接受调用接口并刷新列表", async () => {
    vi.mocked(api.get).mockResolvedValueOnce([invite]);
    vi.mocked(api.post).mockResolvedValueOnce({ accepted: true });
    render(<ShareInvites />);

    const card = await screen.findByLabelText("共享邀请");
    expect(card).toHaveTextContent("京都五日");
    expect(card).toHaveTextContent("owner");

    fireEvent.click(screen.getByRole("button", { name: /接受/ }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/shares/s1/respond", { action: "accept" })
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("点拒绝走 decline，不跳转", async () => {
    vi.mocked(api.get).mockResolvedValueOnce([invite]);
    vi.mocked(api.post).mockResolvedValueOnce({ declined: true });
    render(<ShareInvites />);

    await screen.findByLabelText("共享邀请");
    fireEvent.click(screen.getByRole("button", { name: /拒绝/ }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/shares/s1/respond", { action: "decline" })
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("同行者页面", () => {
  it("owner 视角：有邀请输入框，成员分「编辑中」和「等待接受」", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      myRole: "owner",
      owner: { id: "u1", username: "owner", displayName: null },
      members: [
        { id: "s2", userId: "u2", username: "bob", displayName: "小波", role: "editor", status: "accepted", createdAt: "2026-12-24T00:00:00.000Z" },
        { id: "s3", userId: "u3", username: "amy", displayName: null, role: "editor", status: "pending", createdAt: "2026-12-24T00:00:00.000Z" },
      ],
      myShareId: null,
    });
    render(<CollaboratorsPage />);

    expect(await screen.findByLabelText("输入对方的用户名")).toBeInTheDocument();
    expect(screen.getByText("小波")).toBeInTheDocument();
    expect(screen.getByText(/邀请已发出，等对方接受/)).toBeInTheDocument();

    // 输入用户名点邀请
    fireEvent.change(screen.getByLabelText("输入对方的用户名"), {
      target: { value: "carol" },
    });
    vi.mocked(api.post).mockResolvedValueOnce({ id: "s4" });
    fireEvent.click(screen.getByRole("button", { name: /邀请/ }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/api/travels/t1/shares", { username: "carol" })
    );
  });

  it("协作者视角：没有邀请框，有「退出协作」按钮，点它调用删除接口", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      myRole: "editor",
      owner: { id: "u1", username: "owner", displayName: null },
      members: [
        { id: "s2", userId: "u2", username: "bob", displayName: null, role: "editor", status: "accepted", createdAt: "2026-12-24T00:00:00.000Z" },
      ],
      myShareId: "s2",
    });
    vi.mocked(api.del).mockResolvedValueOnce({ removed: true });
    render(<CollaboratorsPage />);

    expect(await screen.findByText("退出协作")).toBeInTheDocument();
    expect(screen.queryByLabelText("输入对方的用户名")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /退出协作/ }));
    await waitFor(() => expect(api.del).toHaveBeenCalledWith("/api/travels/t1/shares/s2"));
  });
});
