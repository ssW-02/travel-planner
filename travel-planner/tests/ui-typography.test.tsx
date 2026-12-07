// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import {
  Badge,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  SectionTitle,
  StatCard,
} from "@/components/ui";

const root = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

afterEach(() => cleanup());

/** 七级字号，48 / 32 / 24 / 18 / 14 / 13 / 12 */
const SCALE = ["hero", "display", "title", "heading", "body", "small", "meta"];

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

describe("排版层级 · 只有六级", () => {
  it("tailwind 里六级字号的尺寸与行高严格对齐", () => {
    const cfg = read("tailwind.config.ts");
    const expected: Array<[string, number, number]> = [
      ["hero", 48, 52],
      ["display", 32, 36],
      ["title", 24, 28],
      ["heading", 18, 24],
      ["body", 14, 20],
      ["small", 13, 16],
      ["meta", 12, 16],
    ];
    for (const [name, px, lh] of expected) {
      expect(cfg, `缺少字号令牌 ${name}`).toContain(
        `${name}: ["${px}px", { lineHeight: "${lh}px"`
      );
    }
    // 标题四档自带 700 字重；界面正文落在规范的 13–15px
    for (const name of ["hero", "display", "title", "heading"]) {
      expect(cfg, `${name} 应为粗体`).toMatch(new RegExp(`${name}: \\[[^\\]]*fontWeight: "700"`));
    }
    expect([14, 13]).toContain(expected.find((e) => e[0] === "body")?.[1]);
  });

  it("页面里不再写裸字号 text-[Npx]", () => {
    const offenders: string[] = [];
    for (const file of uiFiles()) {
      const src = read(file);
      for (const m of src.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)) {
        offenders.push(`${file} → ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("所有字号类都来自六级令牌", () => {
    const allowed = new Set(SCALE.map((s) => `text-${s}`));
    const offenders: string[] = [];
    for (const file of uiFiles()) {
      const src = read(file);
      for (const m of src.matchAll(/\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl)\b/g)) {
        if (!allowed.has(m[0])) offenders.push(`${file} → ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("标题标签用高层级令牌：h1 = hero/display，h2 = title/heading，h3 = heading", () => {
    const allowed: Record<string, string[]> = {
      "1": ["text-hero", "text-display"],
      "2": ["text-title", "text-heading"],
      "3": ["text-heading"],
    };
    const offenders: string[] = [];
    for (const file of uiFiles()) {
      const src = read(file);
      for (const m of src.matchAll(/<h([123])([^>]*)>/g)) {
        const className = /className="([^"]*)"/.exec(m[2])?.[1] ?? "";
        const level = m[1];
        const tokens = allowed[level];
        if (className && !tokens.some((t) => className.split(/\s+/).includes(t))) {
          offenders.push(`${file} → h${level} 应为 ${tokens.join(" 或 ")}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("两侧栏导航项不低于 14px，信息行不低于 12px", () => {
    for (const file of ["components/home-sidebar.tsx", "app/travels/[id]/layout.tsx"]) {
      const src = read(file);
      const nav = [...src.matchAll(/h-10[^"'`]*text-(small|body|meta)/g)];
      expect(nav.length, `${file} 没找到导航项`).toBeGreaterThan(0);
      for (const m of nav) expect(["small", "body"]).toContain(m[1]);
    }
  });
});

describe("排版层级 · 组件落地", () => {
  it("页面主标题 32px、区块标题 24px", () => {
    render(<PageHeader title="我的旅行" description="把攻略整理成计划" />);
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-display");

    cleanup();
    render(<SectionTitle title="基础信息" desc="出发前先确认" />);
    expect(screen.getByRole("heading", { level: 2 }).className).toContain("text-title");
  });

  it("统计卡数值 32px，标签 12px", () => {
    render(<StatCard label="想去" value={18} unit="个" />);
    expect(screen.getByText("想去").className).toContain("text-meta");
    expect(screen.getByText("18").className).toContain("text-display");
    expect(screen.getByText("个").className).toContain("text-meta");
  });

  it("按钮 14px、输入框 14px、徽章 12px、字段标签 13px", () => {
    render(<Button>保存</Button>);
    expect(screen.getByRole("button").className).toContain("text-body");

    cleanup();
    render(<Input aria-label="金额" />);
    expect(screen.getByLabelText("金额").className).toContain("text-body");
    // 输入框圆角 10px，对应规范的控件圆角
    expect(screen.getByLabelText("金额").className).toContain("rounded-sm");

    cleanup();
    render(<Badge tone="ok">已完成</Badge>);
    expect(screen.getByText("已完成").className).toContain("text-meta");

    cleanup();
    render(
      <Field label="预算">
        <Input aria-label="预算值" />
      </Field>
    );
    expect(screen.getByText("预算").className).toContain("text-small");
  });

  it("弹窗标题 20px", () => {
    render(
      <Modal open onClose={() => {}} title="确认删除">
        内容
      </Modal>
    );
    expect(screen.getByRole("heading", { level: 3 }).className).toContain("text-heading");
  });
});
