import { describe, it, expect } from "vitest";
import {
  MAX_BATCH_COUNT,
  MAX_IMAGE_BYTES,
  fileKey,
  planUploadBatch,
  summarizeUpload,
} from "@/lib/upload-limits";

type F = { name: string; size: number; type: string; lastModified?: number };

const img = (name: string, over: Partial<F> = {}): F => ({
  name,
  size: 1024,
  type: "image/jpeg",
  lastModified: 1,
  ...over,
});

describe("问题三 · 批量上传预检", () => {
  it("一次多选的多张图片全部放行", () => {
    const { accepted, rejected } = planUploadBatch([
      img("a.jpg"),
      img("b.png", { type: "image/png" }),
      img("c.webp", { type: "image/webp" }),
    ]);
    expect(accepted.map((f) => f.name)).toEqual(["a.jpg", "b.png", "c.webp"]);
    expect(rejected).toHaveLength(0);
  });

  it("非图片格式被拒绝并说明原因", () => {
    const { accepted, rejected } = planUploadBatch([
      img("a.jpg"),
      img("note.pdf", { type: "application/pdf" }),
      img("d.gif", { type: "image/gif" }),
    ]);
    expect(accepted.map((f) => f.name)).toEqual(["a.jpg"]);
    expect(rejected.map((r) => r.file.name)).toEqual(["note.pdf", "d.gif"]);
    expect(rejected[0].reason).toMatch(/不是 JPG/);
  });

  it("空文件与超过 10MB 的文件被拒绝", () => {
    const { accepted, rejected } = planUploadBatch([
      img("empty.jpg", { size: 0 }),
      img("huge.jpg", { size: MAX_IMAGE_BYTES + 1 }),
      img("ok.jpg"),
    ]);
    expect(accepted.map((f) => f.name)).toEqual(["ok.jpg"]);
    expect(rejected.find((r) => r.file.name === "empty.jpg")?.reason).toMatch(/为空/);
    expect(rejected.find((r) => r.file.name === "huge.jpg")?.reason).toMatch(/10MB/);
  });

  it("同一批里的重复文件只留一份", () => {
    const { accepted, rejected } = planUploadBatch([img("a.jpg"), img("a.jpg")]);
    expect(accepted).toHaveLength(1);
    expect(rejected[0].reason).toMatch(/已经在列表里/);
  });

  it("同名但内容不同（大小不同）视为两张图", () => {
    const { accepted } = planUploadBatch([img("a.jpg", { size: 100 }), img("a.jpg", { size: 200 })]);
    expect(accepted).toHaveLength(2);
  });

  it("已经上传过的文件可以通过 existingKeys 跳过", () => {
    const first = planUploadBatch([img("a.jpg")]);
    const keys = new Set([fileKey(first.accepted[0])]);
    const second = planUploadBatch([img("a.jpg"), img("b.jpg")], { existingKeys: keys });
    expect(second.accepted.map((f) => f.name)).toEqual(["b.jpg"]);
  });

  it("超过单批上限的部分被拒绝", () => {
    const files = Array.from({ length: MAX_BATCH_COUNT + 3 }, (_, i) =>
      img(`img-${i}.jpg`, { lastModified: i })
    );
    const { accepted, rejected } = planUploadBatch(files);
    expect(accepted).toHaveLength(MAX_BATCH_COUNT);
    expect(rejected).toHaveLength(3);
    expect(rejected[0].reason).toMatch(new RegExp(`最多 ${MAX_BATCH_COUNT} 张`));
  });
});

describe("问题三 · 上传结果汇总", () => {
  it("全部成功", () => {
    expect(summarizeUpload(3, [])).toEqual({ tone: "success", message: "3 张图片已导入" });
  });

  it("部分失败时同时给出成功与失败数量", () => {
    const s = summarizeUpload(3, [{ name: "c.jpg", reason: "网络中断" }]);
    expect(s.tone).toBe("warn");
    expect(s.message).toContain("成功 2 张");
    expect(s.message).toContain("失败 1 张");
  });

  it("全部失败", () => {
    const s = summarizeUpload(2, [
      { name: "a.jpg", reason: "服务未启动" },
      { name: "b.jpg", reason: "服务未启动" },
    ]);
    expect(s.tone).toBe("error");
    expect(s.message).toContain("全部上传失败");
  });

  it("没有可上传内容", () => {
    expect(summarizeUpload(0, []).tone).toBe("error");
  });
});
