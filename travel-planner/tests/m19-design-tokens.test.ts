import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * 视觉重构的护栏。
 *
 * 只看"能不能编译"是不够的：一个 p-5、一个 text-[15px] 就能把 8pt 栅格和
 * 六级字号破坏掉。这里直接扫源码，把规则变成会失败的测试。
 */

const root = path.resolve(__dirname, "..");

function uiFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name).replace(/\\/g, "/");
      if (e.isDirectory()) walk(rel);
      else if (/\.tsx$/.test(e.name)) out.push(rel);
    }
  };
  walk("app");
  walk("components");
  return out;
}

/** tailwind spacing 只保留 0/1/2/3/4/6/8/10/12（0/4/8/12/16/24/32/40/48px） */
const SPACING_KEYS = new Set(["0", "1", "2", "3", "4", "6", "8", "10", "12"]);

const SPACING_PROPS =
  "p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y";

const SIZE_PROPS = "h|w|min-h|min-w|max-h|max-w";

function offendersFor(re: RegExp, allow: (n: string) => boolean, label: string) {
  const bad: string[] = [];
  for (const file of uiFiles()) {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    for (const m of src.matchAll(re)) {
      if (!allow(m[2])) bad.push(`${file} → ${m[0]}（${label}）`);
    }
  }
  return bad;
}

describe("8pt 栅格", () => {
  it("间距类只用 4/8/12/16/24/32/40/48", () => {
    const re = new RegExp(
      `(?:^|[\\s"'\`])(${SPACING_PROPS})-(\\d+(?:\\.\\d+)?)(?=[\\s"'\`]|$)`,
      "g"
    );
    const bad: string[] = [];
    for (const file of uiFiles()) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      for (const m of src.matchAll(re)) {
        const key = m[2];
        if (!SPACING_KEYS.has(key)) bad.push(`${file} → ${m[1]}-${key}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("高度与宽度类只用 8pt 档位", () => {
    const re = new RegExp(`(?:^|[\\s"'\`])(${SIZE_PROPS})-(\\d+)(?=[\\s"'\`]|$)`, "g");
    const bad = offendersFor(re, (n) => SPACING_KEYS.has(n), "尺寸");
    expect(bad).toEqual([]);
  });

  it("不写任意的间距/尺寸像素值", () => {
    const re = new RegExp(`(?:^|[\\s"'\`])(${SPACING_PROPS}|${SIZE_PROPS})-\\[(\\d+)px\\]`, "g");
    const bad: string[] = [];
    for (const file of uiFiles()) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      for (const m of src.matchAll(re)) {
        // 允许文本列宽等少量例外，但必须是 8 的倍数
        if (Number(m[2]) % 8 !== 0) bad.push(`${file} → ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("圆角只用令牌：图片卡 24、玻璃面板 16、控件 10、胶囊", () => {
    const allowed = new Set([
      "rounded-sm",
      "rounded-lg",
      "rounded-2xl",
      "rounded-full",
      "rounded",
      "rounded-l",
      "rounded-r",
      "rounded-t",
      "rounded-b",
    ]);
    const bad: string[] = [];
    for (const file of uiFiles()) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      for (const m of src.matchAll(/\brounded(?:-[a-z0-9]+)?\b/g)) {
        if (!allowed.has(m[0])) bad.push(`${file} → ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("投影只用 soft / lift / float 三档", () => {
    const allowed = new Set(["shadow-soft", "shadow-lift", "shadow-float"]);
    const bad: string[] = [];
    for (const file of uiFiles()) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      for (const m of src.matchAll(/\bshadow(?:-[a-z0-9]+)?\b/g)) {
        if (!allowed.has(m[0])) bad.push(`${file} → ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe("材质层级", () => {
  it("卡片内边距只用 16 / 24 两档，不再出现 p-3、p-5、p-8", () => {
    const bad: string[] = [];
    for (const file of uiFiles()) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      for (const m of src.matchAll(/<Card[^>]*className="([^"]*)"/g)) {
        for (const pad of (m[1] ?? "").matchAll(/(?:^|[\s])(p-[0-9]+|py-[0-9]+|px-[0-9]+)(?=$|[\s])/g)) {
          if (!["p-4", "p-6"].includes(pad[1])) bad.push(`${file} → Card 上的 ${pad[1]}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("行内提示条与分段器用 8px 圆角，卡片才用 16px", () => {
    const bad: string[] = [];
    for (const file of uiFiles()) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      for (const line of src.split("\n")) {
        const inlineNotice =
          /bg-(warnSoft|dangerSoft|okSoft|surfaceAlt)/.test(line) && /px-[0-9]/.test(line);
        if (inlineNotice && /rounded-lg/.test(line)) bad.push(`${file} → ${line.trim().slice(0, 80)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("侧栏宽度落在 8pt 上", () => {
    for (const [file, width] of [
      ["components/home-sidebar.tsx", "264"],
      ["app/travels/[id]/layout.tsx", "256"],
    ] as const) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      expect(src, `${file} 侧栏宽度`).toContain(`w-[${width}px]`);
      expect(Number(width) % 8).toBe(0);
    }
  });

  it("正文容器只用两档宽度：旅行列表 max-w-wide（Hero 全幅），内页 max-w-content", () => {
    const home = fs.readFileSync(path.join(root, "app/trips/page.tsx"), "utf8");
    expect(home, "旅行列表页应使用 max-w-wide").toContain("max-w-wide");
    const inner = fs.readFileSync(path.join(root, "app/travels/[id]/layout.tsx"), "utf8");
    expect(inner, "内页应使用 max-w-content").toContain("max-w-content");
    for (const file of ["app/trips/page.tsx", "app/travels/[id]/layout.tsx"]) {
      expect(fs.readFileSync(path.join(root, file), "utf8"), `${file} 不应再写 1160px`).not.toContain(
        "1160px"
      );
    }
  });

  it("旅行列表主视觉是大标题 + 黑色胶囊主按钮", () => {
    const home = fs.readFileSync(path.join(root, "app/trips/page.tsx"), "utf8");
    // 标题落在主视觉里，且带衬线斜体点缀词
    expect(home).toContain("accent-serif");
    expect(home).toContain("<h1 className=\"mt-3 text-hero text-ink\">");
    // 主按钮是实心主色 + 大号
    expect(home).toMatch(/<Button variant="primary" size="lg">/);
    // 旅行卡是图底 + 玻璃信息面板的三层结构（组件在 components/travel-card.tsx）
    const card = fs.readFileSync(path.join(root, "components/travel-card.tsx"), "utf8");
    expect(card).toContain("trip-card__img");
    expect(card).toContain("trip-card__panel glass");
  });

  it("内页标题统一走 PageHeader（32px 主标题 + 发丝线）", () => {
    const pages = [
      "app/travels/[id]/page.tsx",
      "app/travels/[id]/sources/page.tsx",
      "app/travels/[id]/resources/page.tsx",
      "app/travels/[id]/plan/page.tsx",
      "app/travels/[id]/itinerary/page.tsx",
      "app/travels/[id]/bookings/page.tsx",
      "app/travels/[id]/versions/page.tsx",
      "app/travels/[id]/settings/page.tsx",
    ];
    for (const file of pages) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      expect(src, `${file} 缺少 PageHeader`).toContain("<PageHeader");
    }
  });
});
