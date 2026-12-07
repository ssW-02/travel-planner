// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  Progress,
  Segmented,
  StatCard,
} from "@/components/ui";

const root = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

// vitest 没开 globals，RTL 的自动清理不会生效，这里手动清理
afterEach(() => cleanup());

describe("设计系统 · 令牌层", () => {
  it("颜色令牌覆盖纸底、表面、文字、发丝线与语义色", () => {
    const cfg = read("tailwind.config.ts");
    for (const token of [
      "paper",
      "paperDeep",
      "surface",
      "surfaceAlt",
      "ink",
      "inkSoft",
      "muted",
      "faint",
      "line",
      "lineStrong",
      "accent",
      "accentSoft",
      "flame",
      "sea",
      "glass",
      "ok",
      "warn",
      "danger",
    ]) {
      expect(cfg, `缺少颜色令牌 ${token}`).toContain(`${token}:`);
    }
  });

  it("间距只保留 8pt 栅格的九档", () => {
    const cfg = read("tailwind.config.ts");
    const block = /spacing:\s*\{([\s\S]*?)\}/.exec(cfg)?.[1] ?? "";
    const pairs = [...block.matchAll(/(\d+):\s*"(\d+)px"/g)].map((m) => [m[1], Number(m[2])]);
    expect(pairs.map((p) => p[1])).toEqual([0, 4, 8, 12, 16, 24, 32, 40, 48]);
  });

  it("圆角与阴影提供语义令牌", () => {
    const cfg = read("tailwind.config.ts");
    expect(cfg).toContain("borderRadius");
    expect(cfg).toContain("soft:");
    expect(cfg).toContain("lift:");
    expect(cfg).toContain("float:");
  });

  it("全局样式给出纸色底、16px 基准与键盘焦点环", () => {
    const css = read("app/globals.css");
    expect(css).toMatch(/--paper:\s*#ffffff/i);
    expect(css).toMatch(/--accent:/);
    expect(css).toMatch(/--flame:/);
    expect(css).toMatch(/--sea:/);
    expect(css).toMatch(/--glass:/);
    expect(css).toMatch(/font-size:\s*16px/);
    expect(css).toMatch(/:focus-visible/);
    expect(css).toMatch(/card-lift/);
    // 玻璃白：12px 背景模糊，并且放在 components 层，工具类可以覆盖底色
    expect(css).toMatch(/\.glass\s*\{[\s\S]*?backdrop-filter:\s*blur\(12px\)/);
    expect(css).toMatch(/@layer components\s*\{\s*\/\* 玻璃白/);
    // 背景不再用渐变堆装饰
    expect(css).not.toMatch(/radial-gradient|linear-gradient/);
  });

  it("页面里不出现裸十六进制颜色", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = path.join(dir, e.name).replace(/\\/g, "/");
        if (e.isDirectory()) walk(rel);
        else if (/\.tsx$/.test(e.name)) {
          const src = read(rel);
          for (const m of src.matchAll(/#[0-9a-fA-F]{3,6}/g)) {
            offenders.push(`${rel} → ${m[0]}`);
          }
        }
      }
    };
    walk("app");
    walk("components");
    expect(offenders).toEqual([]);
  });
});

describe("设计系统 · 基础组件", () => {
  it("主按钮是墨色实心胶囊，loading 时禁用并显示旋转图标", () => {
    const { rerender } = render(<Button variant="primary">保存</Button>);
    const btn = screen.getByRole("button", { name: "保存" });
    expect(btn.className).toContain("bg-ink");
    expect(btn.className).toContain("rounded-full");
    expect(btn.className).toContain("btn-primary");
    expect(btn).toBeEnabled();

    rerender(
      <Button variant="primary" loading>
        保存
      </Button>
    );
    expect(btn).toBeDisabled();
    expect(btn.querySelector(".animate-spin")).not.toBeNull();
  });

  it("按钮三档高度落在 8pt 上：32 / 40 / 48", () => {
    const { rerender } = render(<Button size="sm">小</Button>);
    expect(screen.getByRole("button").className).toContain("h-8");
    rerender(<Button>中</Button>);
    expect(screen.getByRole("button").className).toContain("h-10");
    rerender(<Button size="lg">大</Button>);
    expect(screen.getByRole("button").className).toContain("h-12");
  });

  it("徽章按语义着色并保持 24px 高的胶囊", () => {
    const { rerender } = render(<Badge tone="ok">已完成</Badge>);
    const ok = screen.getByText("已完成");
    expect(ok.className).toContain("bg-okSoft");
    expect(ok.className).toContain("h-6");
    expect(ok.className).toContain("rounded-full");
    rerender(<Badge tone="danger">失败</Badge>);
    expect(screen.getByText("失败").className).toContain("bg-dangerSoft");
    // 「待规划」这类中性标签是白玻璃底
    cleanup();
    render(<Badge tone="muted">待规划</Badge>);
    expect(screen.getByText("待规划").className).toContain("glass");
  });

  it("可点击卡片带悬浮动效，静态卡片保持安静", () => {
    const { rerender } = render(<Card hoverable>x</Card>);
    expect(screen.getByText("x").className).toContain("card-lift");
    rerender(<Card>x</Card>);
    expect(screen.getByText("x").className).not.toContain("card-lift");
  });

  it("卡片是玻璃白 + 发丝线，不默认加投影", () => {
    render(<Card data-testid="card">x</Card>);
    const cls = screen.getByTestId("card").className;
    expect(cls).toContain("border-line");
    expect(cls).toContain("glass");
    expect(cls).not.toContain("shadow");
  });

  it("表单字段用容器而非 label 包裹，避免多控件抢焦点", () => {
    render(
      <Field label="预算" required hint="留空表示不确定">
        <Input aria-label="金额" />
        <Input aria-label="备注" />
      </Field>
    );
    expect(screen.getByText("预算")).toBeInTheDocument();
    expect(screen.getByText("*")).toBeInTheDocument();
    expect(screen.getByText("留空表示不确定")).toBeInTheDocument();
    expect(document.querySelector("label")).toBeNull();
  });
});

describe("设计系统 · 页面级组件", () => {
  it("PageHeader 用 32px 主标题与发丝线分隔", () => {
    render(
      <PageHeader
        eyebrow="旅行工作台"
        title="京都五日"
        description="4 月 1 日出发"
        actions={<button>创建</button>}
      />
    );
    expect(screen.getByText("旅行工作台")).toBeInTheDocument();
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent("京都五日");
    expect(title.className).toContain("text-display");
    expect(screen.getByRole("heading", { level: 1 }).closest("header")?.className).toContain(
      "border-b"
    );
    expect(screen.getByRole("button", { name: "创建" })).toBeInTheDocument();
  });

  it("StatCard 标签 12px、数值 32px 加粗、单位 12px", () => {
    render(<StatCard label="已整理资源" value={12} unit="个" icon={<span>i</span>} />);
    expect(screen.getByText("已整理资源").className).toContain("text-meta");
    expect(screen.getByText("12").className).toContain("text-display");
    expect(screen.getByText("个").className).toContain("text-meta");
  });

  it("Segmented 会回传被选中的值", () => {
    const onChange = vi.fn();
    render(
      <Segmented
        value="total"
        onChange={onChange}
        options={[
          { value: "total", label: "总预算" },
          { value: "per_person", label: "人均" },
        ]}
      />
    );
    fireEvent.click(screen.getByRole("tab", { name: "人均" }));
    expect(onChange).toHaveBeenCalledWith("per_person");
    expect(screen.getByRole("tab", { name: "总预算" })).toHaveAttribute("aria-selected", "true");
  });

  it("Progress 暴露无障碍进度值并夹取 0-100", () => {
    render(<Progress value={140} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });
});
