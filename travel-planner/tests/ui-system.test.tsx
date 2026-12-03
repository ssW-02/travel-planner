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

describe("问题一 · 设计令牌存在且可被 Tailwind 生成", () => {
  it("tailwind 配置里定义了语义色、圆角与阴影", () => {
    const cfg = read("tailwind.config.ts");
    for (const token of [
      "accent",
      "accentDeep",
      "accentSoft",
      "ink",
      "inkSoft",
      "muted",
      "faint",
      "line",
      "lineStrong",
      "surface",
      "paper",
      "rail",
      "railActive",
      "railText",
    ]) {
      expect(cfg, `缺少颜色令牌 ${token}`).toContain(`${token}:`);
    }
    expect(cfg).toContain("soft:");
    expect(cfg).toContain("lift:");
    expect(cfg).toContain("borderRadius");
  });

  it("全局样式定义了背景、字号基准与键盘焦点样式", () => {
    const css = read("app/globals.css");
    expect(css).toMatch(/--accent:/);
    // 问题八把基准字号抬到 16px，这里守住新基准
    expect(css).toMatch(/font-size:\s*16px/);
    expect(css).toMatch(/:focus-visible/);
    expect(css).toMatch(/card-lift/);
  });

  it("页面不再直接写字面量旧配色（#185fa5 / #f1efe8 等）", () => {
    const stack = ["app", "components"];
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = path.join(dir, e.name);
        if (e.isDirectory()) walk(rel);
        else if (/\.tsx$/.test(e.name)) {
          const src = read(rel);
          for (const legacy of ["#185fa5", "#f1efe8", "#9dc0e2", "#b5b3aa", "#cfd9e4"]) {
            if (src.includes(legacy)) offenders.push(`${rel} → ${legacy}`);
          }
        }
      }
    };
    for (const d of stack) walk(d);
    expect(offenders).toEqual([]);
  });
});

describe("问题一 · 基础组件可用", () => {
  it("按钮主色使用 accent 令牌，loading 时禁用并显示旋转图标", () => {
    const { rerender } = render(<Button variant="primary">保存</Button>);
    const btn = screen.getByRole("button", { name: "保存" });
    expect(btn.className).toContain("bg-accent");
    expect(btn).toBeEnabled();

    rerender(
      <Button variant="primary" loading>
        保存
      </Button>
    );
    expect(btn).toBeDisabled();
    expect(btn.querySelector(".animate-spin")).not.toBeNull();
  });

  it("按钮有三档尺寸", () => {
    const { rerender } = render(<Button size="sm">小</Button>);
    expect(screen.getByRole("button").className).toContain("h-8");
    rerender(<Button size="lg">大</Button>);
    expect(screen.getByRole("button").className).toContain("h-11");
  });

  it("徽章按语义着色", () => {
    const { rerender } = render(<Badge tone="ok">已完成</Badge>);
    expect(screen.getByText("已完成").className).toContain("bg-okSoft");
    rerender(<Badge tone="danger">失败</Badge>);
    expect(screen.getByText("失败").className).toContain("bg-dangerSoft");
  });

  it("可点击卡片带悬浮动效，静态卡片不带", () => {
    const { rerender } = render(<Card hoverable>x</Card>);
    expect(screen.getByText("x").className).toContain("card-lift");
    rerender(<Card>x</Card>);
    expect(screen.getByText("x").className).not.toContain("card-lift");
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
    // 两个控件都不应被 label 抢占
    expect(document.querySelector("label")).toBeNull();
  });
});

describe("问题一 · 页面级组件", () => {
  it("PageHeader 渲染眉标、大标题、描述与操作区", () => {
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
    // 主标题要够大，视觉层级才成立（问题八后基准为 30px）
    expect(title.className).toMatch(/text-\[30px\]/);
    expect(screen.getByText("4 月 1 日出发")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "创建" })).toBeInTheDocument();
  });

  it("StatCard 显示标签、数值、单位与图标", () => {
    render(<StatCard label="已整理资源" value={12} unit="个" icon={<span>i</span>} />);
    expect(screen.getByText("已整理资源")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("个")).toBeInTheDocument();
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
