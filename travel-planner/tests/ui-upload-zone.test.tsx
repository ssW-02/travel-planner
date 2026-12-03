// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { UploadZone } from "@/components/upload-zone";

afterEach(() => cleanup());

function imgFile(name: string, type = "image/jpeg") {
  return new File([new Uint8Array([1, 2, 3])], name, { type, lastModified: 1 });
}

describe("问题三 · 图片上传区支持多选", () => {
  it("文件输入框带 multiple 属性", () => {
    render(<UploadZone onFiles={vi.fn()} />);
    const input = screen.getByTestId("image-input") as HTMLInputElement;
    expect(input.multiple).toBe(true);
    expect(input.accept).toContain("image/png");
  });

  it("一次选中 3 张会把 3 个文件一起交给上层", () => {
    const onFiles = vi.fn();
    render(<UploadZone onFiles={onFiles} />);
    const input = screen.getByTestId("image-input") as HTMLInputElement;
    const files = [imgFile("a.jpg"), imgFile("b.png", "image/png"), imgFile("c.webp", "image/webp")];
    fireEvent.change(input, { target: { files } });

    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(onFiles.mock.calls[0][0]).toHaveLength(3);
    expect((onFiles.mock.calls[0][0] as File[]).map((f) => f.name)).toEqual([
      "a.jpg",
      "b.png",
      "c.webp",
    ]);
  });

  it("拖拽多个文件时也全部接收", () => {
    const onFiles = vi.fn();
    render(<UploadZone onFiles={onFiles} />);
    const zone = screen.getByText(/拖拽图片到这里/).parentElement!;
    fireEvent.drop(zone, {
      dataTransfer: { files: [imgFile("a.jpg"), imgFile("b.jpg")] },
    });
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(onFiles.mock.calls[0][0]).toHaveLength(2);
  });

  it("上传中展示逐张进度", () => {
    render(<UploadZone onFiles={vi.fn()} progress={{ done: 2, total: 5 }} />);
    expect(screen.getByText("正在上传 2 / 5")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it("禁用状态下按钮不可点", () => {
    render(<UploadZone onFiles={vi.fn()} disabled />);
    expect(screen.getByRole("button", { name: /选择图片/ })).toBeDisabled();
  });
});
