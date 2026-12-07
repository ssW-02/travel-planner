import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * 问题三 · 配色统一到封面
 *
 * 封面上只有三种颜色：左栏的海岸橘、右侧的海水青、沙子的白。
 * 这里把「白底 + 橘主色 + 青语义色」变成会失败的测试：
 * 奶油色回潮、换一个不相干的主题色、或者小字对比度掉了，都会当场报错。
 */

const root = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

const cfg = read("tailwind.config.ts");
const css = read("app/globals.css");

function color(name: string): string {
  const m = new RegExp(`${name}:\\s*"(#[0-9A-Fa-f]{6})"`).exec(cfg);
  if (!m) throw new Error(`tailwind 里找不到颜色令牌 ${name}`);
  return m[1];
}

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** sRGB 相对亮度（WCAG） */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** 色相角，用来确认主色和封面是同一个色系 */
function hue(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function hueDistance(a: string, b: string): number {
  const diff = Math.abs(hue(a) - hue(b)) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function uiFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name).replace(/\\/g, "/");
      if (e.isDirectory()) walk(rel);
      else if (/\.(tsx|ts)$/.test(e.name)) out.push(rel);
    }
  };
  walk("app");
  walk("components");
  return out;
}

describe("配色 · 白底取代奶油色", () => {
  it("页面底色与表面都是纯白", () => {
    expect(color("paper").toLowerCase()).toBe("#ffffff");
    expect(color("surface").toLowerCase()).toBe("#ffffff");
    expect(color("surfaceAlt").toLowerCase()).toBe("#fafaf8");
  });

  it("次级底色是中性灰，不带黄", () => {
    const [r, g, b] = channels(color("paperDeep"));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(6);
    // 不是奶油：红色分量不比蓝绿高太多
    expect(r - b).toBeLessThanOrEqual(6);
  });

  it("旧的奶油/鼠尾草色值全站清零", () => {
    const cream = ["F6F2EA", "EFEAE0", "E7E1D5", "FBF9F4", "F1ECE2", "E4EBDB", "A8B99A"];
    for (const hex of cream) {
      expect(cfg.toUpperCase(), `tailwind 里仍有 ${hex}`).not.toContain(hex);
      expect(css.toUpperCase(), `globals.css 里仍有 ${hex}`).not.toContain(hex);
    }
    for (const file of uiFiles()) {
      const src = read(file);
      expect(src, `${file} 仍提到奶油/鼠尾草`).not.toMatch(/奶油|鼠尾草|\bsage\b|Sage/);
    }
  });

  it("body 直接用 --paper 铺底，页面里没有裸色值", () => {
    expect(css).toMatch(/--paper:\s*#ffffff/i);
    expect(css).toMatch(/body\s*\{[\s\S]*?background:\s*var\(--paper\)/);
    for (const file of uiFiles()) {
      expect(read(file), `${file} 出现裸十六进制色`).not.toMatch(/#[0-9a-fA-F]{3,6}/);
    }
  });
});

describe("配色 · 主色来自首页封面", () => {
  it("封面原色与海水色被原样收进令牌", () => {
    expect(color("flame").toUpperCase()).toBe("#FF8357");
    expect(color("sea").toUpperCase()).toBe("#0E7C7B");
  });

  it("可读主色是同一个色系，只是压暗到能当小字用", () => {
    expect(hueDistance(color("accent"), color("flame"))).toBeLessThanOrEqual(20);
    // 比封面原色更深：亮度更低，才撑得住 12–14px 的文字
    expect(luminance(color("accent"))).toBeLessThan(luminance(color("flame")));
  });

  it("小字颜色在白底上达到 4.5:1", () => {
    for (const token of ["ink", "muted", "accent", "ok", "danger"]) {
      expect(contrast(color(token), "#FFFFFF"), `${token} 对比度不足`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("语义成功色来自封面海水青，不再是绿色", () => {
    expect(hueDistance(color("ok"), color("sea"))).toBeLessThanOrEqual(10);
    // 小字用的那档比装饰色更深，浅底上也撑得住
    expect(luminance(color("ok"))).toBeLessThan(luminance(color("sea")));
    expect(color("okSoft").toLowerCase()).toBe(color("seaSoft").toLowerCase());
    expect(contrast(color("ok"), color("okSoft"))).toBeGreaterThanOrEqual(4.5);
  });

  it("全站仍穿过彩色：主色只出现在橘色系，没有引入第三种强调色", () => {
    const hueOfAccents = ["accent", "accentSoft", "accentSoftDeep", "flame"].map((t) => hue(color(t)));
    for (const h of hueOfAccents) {
      expect(h > 0 && h < 40, `强调色色相 ${h.toFixed(1)}° 离开了封面橘的范围`).toBe(true);
    }
  });
});

describe("配色 · 落地到页面", () => {
  it("落地页左栏用封面橘，文字用墨色", () => {
    const page = read("app/page.tsx");
    expect(page).toContain("bg-flame");
    expect(page).toContain("text-ink");
  });

  it("侧栏与内页侧栏都是纯白底 + 发丝线", () => {
    for (const file of ["components/home-sidebar.tsx", "app/travels/[id]/layout.tsx"]) {
      const src = read(file);
      expect(src, `${file} 侧栏底色`).toContain("bg-paper");
      expect(src, `${file} 侧栏分隔线`).toContain("border-line");
    }
  });

  it("选中态用浅灰内嵌色，不在白底上再放白底", () => {
    const files = [
      "components/home-sidebar.tsx",
      "components/ui.tsx",
      "app/travels/[id]/layout.tsx",
    ];
    for (const file of files) {
      expect(read(file), `${file} 选中态`).toMatch(/bg-paperDeep font-(semibold|medium)/);
    }
    expect(read("components/home-sidebar.tsx")).not.toMatch(/bg-surface font-semibold/);
  });

  it("进度条：常规用封面橘，完成态用海水青", () => {
    const ui = read("components/ui.tsx");
    expect(ui).toContain('"bg-sea"');
    expect(ui).toContain('"bg-flame"');
  });
});
