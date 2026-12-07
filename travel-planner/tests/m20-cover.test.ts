import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_COVER, HERO_COVER, coverFor, heroCoverFor } from "@/lib/cover";

/**
 * 目的地 → 封面图的映射是纯展示层的：不改数据结构，只按文字挑图。
 * 这里同时确认引用到的图片文件真实存在，避免页面上出现破图。
 */

const root = path.resolve(__dirname, "..");

describe("封面图 · 目的地匹配", () => {
  it("认得的目的地返回对应封面", () => {
    expect(coverFor("日本·京都")).toBe("/covers/kyoto.jpg");
    expect(coverFor("京都")).toBe("/covers/kyoto.jpg");
    expect(coverFor("东京")).toBe("/covers/kyoto.jpg");
    expect(coverFor("北京")).toBe("/covers/beijing.jpg");
    expect(coverFor("Beijing")).toBe("/covers/beijing.jpg");
  });

  it("认不出的目的地和空值都用通用图兜底", () => {
    expect(coverFor("曼谷")).toBe(DEFAULT_COVER);
    expect(coverFor("国内")).toBe(DEFAULT_COVER);
    expect(coverFor("")).toBe(DEFAULT_COVER);
    expect(coverFor(null)).toBe(DEFAULT_COVER);
    expect(coverFor(undefined)).toBe(DEFAULT_COVER);
  });

  it("匹配不区分大小写，且容忍首尾空格", () => {
    expect(coverFor("  KYOTO  ")).toBe("/covers/kyoto.jpg");
    expect(coverFor("kyoto")).toBe("/covers/kyoto.jpg");
  });
});

describe("封面图 · 首页 Hero", () => {
  it("没有旅行时用通用 Hero 图", () => {
    expect(heroCoverFor([])).toBe(HERO_COVER);
    expect(heroCoverFor([null, "", undefined])).toBe(HERO_COVER);
  });

  it("有旅行时取第一份有目的地的旅行封面", () => {
    expect(heroCoverFor([null, "日本·京都", "北京"])).toBe("/covers/kyoto.jpg");
    expect(heroCoverFor(["北京"])).toBe("/covers/beijing.jpg");
  });
});

describe("封面图 · 文件真实存在", () => {
  it("映射里引用到的图片都在 public/covers 下", () => {
    for (const file of ["hero.jpg", "kyoto.jpg", "beijing.jpg", "generic.jpg"]) {
      const p = path.join(root, "public", "covers", file);
      expect(fs.existsSync(p), `缺少 public/covers/${file}`).toBe(true);
      expect(fs.statSync(p).size, `${file} 不应为空文件`).toBeGreaterThan(1000);
    }
  });

  it("映射结果都以 /covers/ 开头，能被 Next 的 public 目录直接访问", () => {
    for (const d of ["日本·京都", "北京", "未知目的地"]) {
      expect(coverFor(d)).toMatch(/^\/covers\/[a-z]+\.jpg$/);
    }
  });

  it("首页 Hero 背景是宽幅 JPEG，宽度足够在 1280 容器里铺满", async () => {
    const buf = fs.readFileSync(path.join(root, "public", "covers", "hero.jpg"));
    // JPEG 文件头：FF D8 开头
    expect(buf[0]).toBe(0xff);
    expect(buf[1]).toBe(0xd8);
    const width = buf.readUInt16BE(buf.indexOf(Buffer.from([0xff, 0xc0])) + 7);
    const height = buf.readUInt16BE(buf.indexOf(Buffer.from([0xff, 0xc0])) + 5);
    expect(width).toBeGreaterThanOrEqual(1536);
    expect(width).toBeGreaterThan(height);
    expect(buf.length).toBeGreaterThan(100_000);
  });
});
