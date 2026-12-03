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

/** 可读下限：低于这个字号的数字标签在 13 寸屏上基本看不清 */
const MIN_PX = 13;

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

function sizesIn(src: string): number[] {
  return [...src.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)].map((m) => Number(m[1]));
}

describe("问题八 · 字号下限守卫", () => {
  it("app/components 里不存在小于 13px 的字号", () => {
    const offenders: string[] = [];
    for (const file of uiFiles()) {
      for (const n of sizesIn(read(file))) {
        if (n < MIN_PX) offenders.push(`${file} → ${n}px`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("正文与列表主名称不再停留在 13px（关键内容放大到 15px 以上）", () => {
    const bodyish: string[] = [];
    for (const file of uiFiles()) {
      const src = read(file);
      // 带行高的长文本就是正文，它必须 ≥ 15px
      for (const m of src.matchAll(/text-\[(\d+(?:\.\d+)?)px\]([^"'`]*)/g)) {
        const n = Number(m[1]);
        const rest = m[2] ?? "";
        const isProse = /leading-(6|7|8)/.test(rest);
        if (isProse && n < 15) bodyish.push(`${file} → ${n}px`);
      }
    }
    expect(bodyish).toEqual([]);
  });

  it("标题标签（h1/h2/h3）的字号不低于 18px", () => {
    const small: string[] = [];
    for (const file of uiFiles()) {
      const src = read(file);
      for (const m of src.matchAll(/<h([123])([^>]*)>/g)) {
        const className = /className="([^"]*)"/.exec(m[2])?.[1] ?? "";
        const size = /text-\[(\d+(?:\.\d+)?)px\]/.exec(className);
        if (size && Number(size[1]) < 18) {
          small.push(`${file} → h${m[1]} ${size[1]}px`);
        }
      }
    }
    expect(small).toEqual([]);
  });

  it("两侧栏的导航项字号不小于 16px", () => {
    for (const file of ["components/home-sidebar.tsx", "app/travels/[id]/layout.tsx"]) {
      const src = read(file);
      // 导航项形如：flex ... rounded-xl px-3 py-2.5 text-left text-[Npx]
      const nav = [...src.matchAll(/rounded-xl px-3 py-2\.5[^"'`]*text-\[(\d+(?:\.\d+)?)px\]/g)];
      expect(nav.length, `${file} 没找到导航项`).toBeGreaterThan(0);
      for (const n of nav) expect(Number(n[1]), `${file} 导航项偏小`).toBeGreaterThanOrEqual(16);
    }
  });
});

describe("问题八 · 字号阶梯令牌", () => {
  it("tailwind 里定义了 meta/label/body/lead/title/hero 六级字号", () => {
    const cfg = read("tailwind.config.ts");
    expect(cfg).toContain("fontSize");
    const expected: Array<[string, number]> = [
      ["meta", 13],
      ["label", 14],
      ["body", 16],
      ["lead", 17],
      ["title", 22],
      ["hero", 30],
    ];
    for (const [name, px] of expected) {
      expect(cfg, `缺少字号令牌 ${name}`).toContain(`${name}: ["${px}px"`);
    }
  });

  it("全局基准字号与表单控件字号都是 16px", () => {
    const css = read("app/globals.css");
    expect(css).toMatch(/body\s*\{[\s\S]*?font-size:\s*16px/);
    expect(css).toMatch(/input,[\s\S]*?font-size:\s*16px/);
  });
});

describe("问题八 · 关键组件字号", () => {
  it("页面主标题 30px、区块标题 22px", () => {
    render(<PageHeader title="我的旅行" description="把攻略整理成计划" />);
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-[30px]");

    cleanup();
    render(<SectionTitle title="基础信息" desc="出发前先确认" />);
    expect(screen.getByRole("heading", { level: 2 }).className).toContain("text-[22px]");
  });

  it("统计卡数值够大，标签不低于 14px", () => {
    render(<StatCard label="想去" value={18} unit="个" />);
    expect(screen.getByText("想去").className).toContain("text-[14px]");
    expect(screen.getByText("18").className).toContain("text-[26px]");
  });

  it("按钮、输入框、徽章、字段标签都在 14px 以上", () => {
    render(<Button>保存</Button>);
    expect(screen.getByRole("button").className).toContain("text-[16px]");

    cleanup();
    render(<Input aria-label="金额" />);
    expect(screen.getByLabelText("金额").className).toContain("text-[16px]");

    cleanup();
    render(<Badge tone="ok">已完成</Badge>);
    expect(screen.getByText("已完成").className).toContain("text-[14px]");

    cleanup();
    render(
      <Field label="预算">
        <Input aria-label="预算值" />
      </Field>
    );
    expect(screen.getByText("预算").className).toContain("text-[15px]");
  });

  it("弹窗标题不低于 18px", () => {
    render(
      <Modal open onClose={() => {}} title="确认删除">
        内容
      </Modal>
    );
    expect(screen.getByRole("heading", { level: 3 }).className).toContain("text-[18px]");
  });
});
