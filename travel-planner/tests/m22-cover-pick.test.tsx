// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { COVER_LIBRARY } from "@/lib/cover";
import { TravelCard } from "@/components/travel-card";
import { CoverPicker } from "@/components/cover-picker";

const CITY = "/covers/library/city-street.jpg";
/** 1x1 透明 PNG */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

const travel = {
  id: "t1",
  name: "京都五日",
  destination: "日本·京都",
  startDate: "2026-04-01",
  endDate: "2026-04-05",
  travelerCount: 2,
  groupId: null,
  sourceCount: 3,
  resourceCount: 12,
  hasActiveItinerary: true,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

vi.mock("@/lib/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

import { api } from "@/lib/client";

beforeEach(() => {
  cleanup();
  vi.mocked(api.post).mockReset();
});

describe("问题三 · 旅行卡与更换封面面板", () => {
  it("旅行卡优先显示自选封面，没有自选时按目的地匹配", () => {
    const { rerender, container } = render(
      <TravelCard travel={{ ...travel, coverUrl: CITY }} onDelete={vi.fn()} onMove={vi.fn()} onPickCover={vi.fn()} />
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(CITY);

    rerender(
      <TravelCard travel={{ ...travel, coverUrl: null }} onDelete={vi.fn()} onMove={vi.fn()} onPickCover={vi.fn()} />
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/covers/kyoto.jpg");
  });

  it("卡片上有「更换封面」入口，点击会通知外层", () => {
    const onPickCover = vi.fn();
    render(<TravelCard travel={travel} onDelete={vi.fn()} onMove={vi.fn()} onPickCover={onPickCover} />);
    fireEvent.click(screen.getByRole("button", { name: "更换封面 京都五日" }));
    expect(onPickCover).toHaveBeenCalledTimes(1);
  });

  it("面板列出图库，选中一张后点「使用这张」回传该地址", async () => {
    const onChoose = vi.fn();
    render(
      <CoverPicker travelName="京都五日" current={null} saving={false} onClose={vi.fn()} onChoose={onChoose} />
    );
    const use = screen.getByRole("button", { name: "使用这张" });
    expect(use).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "封面 老城街巷" }));
    expect(screen.getByRole("button", { name: "封面 老城街巷" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(use);
    await waitFor(() => expect(onChoose).toHaveBeenCalledWith(CITY));
  });

  it("选「自动匹配」会把封面清空", async () => {
    const onChoose = vi.fn();
    render(
      <CoverPicker travelName="京都五日" current={CITY} saving={false} onClose={vi.fn()} onChoose={onChoose} />
    );
    expect(screen.getByRole("button", { name: "封面 老城街巷" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /自动匹配/ }));
    fireEvent.click(screen.getByRole("button", { name: "使用这张" }));
    await waitFor(() => expect(onChoose).toHaveBeenCalledWith(null));
  });

  it("按分类筛选图库", () => {
    render(
      <CoverPicker travelName="京都五日" current={null} saving={false} onClose={vi.fn()} onChoose={vi.fn()} />
    );
    expect(screen.getAllByRole("button", { name: /^封面 / })).toHaveLength(COVER_LIBRARY.length);
    fireEvent.click(screen.getByRole("tab", { name: "城市" }));
    const cityCount = COVER_LIBRARY.filter((c) => c.group === "city").length;
    expect(screen.getAllByRole("button", { name: /^封面 / })).toHaveLength(cityCount);
    expect(screen.getByRole("button", { name: "封面 老城街巷" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "封面 雪山湖泊" })).not.toBeInTheDocument();
  });

  it("上传图片：先上传拿到地址，再直接设为封面", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ url: "/api/covers/173-cover.png" });
    const onChoose = vi.fn();
    render(
      <CoverPicker travelName="京都五日" current={null} saving={false} onClose={vi.fn()} onChoose={onChoose} />
    );
    const input = screen.getByTestId("cover-file-input") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([PNG], "mine.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(onChoose).toHaveBeenCalledWith("/api/covers/173-cover.png"));
    const form = vi.mocked(api.post).mock.calls[0][1] as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("file")).toBeInstanceOf(File);
  });

  it("上传不支持的格式时不会发请求，也不会改封面", async () => {
    const onChoose = vi.fn();
    render(
      <CoverPicker travelName="京都五日" current={null} saving={false} onClose={vi.fn()} onChoose={onChoose} />
    );
    const input = screen.getByTestId("cover-file-input") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([PNG], "mine.gif", { type: "image/gif" })] },
    });
    await waitFor(() => expect(api.post).not.toHaveBeenCalled());
    expect(onChoose).not.toHaveBeenCalled();
  });
});
