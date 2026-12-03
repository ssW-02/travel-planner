// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BudgetField } from "@/components/budget-field";

afterEach(() => cleanup());

function setup(props: Partial<Parameters<typeof BudgetField>[0]> = {}) {
  const onChange = vi.fn();
  const onTypeChange = vi.fn();
  const utils = render(
    <BudgetField
      value={null}
      type="total"
      travelerCount={2}
      onChange={onChange}
      onTypeChange={onTypeChange}
      {...props}
    />
  );
  return { onChange, onTypeChange, ...utils };
}

describe("问题七 · 预算栏可以直接输入金额", () => {
  it("金额输入框存在且可编辑", () => {
    const { onChange } = setup();
    const input = screen.getByLabelText("预算金额");
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "12000" } });
    expect(input).toHaveValue("12000");
    expect(onChange).toHaveBeenLastCalledWith(12000);
  });

  it("输入带千分位的文本也能解析成数字", () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText("预算金额"), { target: { value: "12,000" } });
    expect(onChange).toHaveBeenLastCalledWith(12000);
  });

  it("输入非法内容不会把 NaN 写进表单", () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText("预算金额"), { target: { value: "abc" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("失焦后格式化成千分位", () => {
    setup();
    const input = screen.getByLabelText("预算金额") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "12000" } });
    fireEvent.blur(input);
    expect(input.value).toBe("12,000");
  });

  it("快捷金额可以一键填入", () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "¥20,000" }));
    expect(onChange).toHaveBeenLastCalledWith(20000);
    expect(screen.getByLabelText("预算金额")).toHaveValue("20,000");
  });

  it("总额/人均切换会回调，且提示随之变化", () => {
    const { onTypeChange } = setup({ value: 12000 });
    expect(screen.getByText("人均约 ¥6,000")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "人均" }));
    expect(onTypeChange).toHaveBeenCalledWith("per_person");

    cleanup();
    render(
      <BudgetField
        value={6000}
        type="per_person"
        travelerCount={2}
        onChange={vi.fn()}
        onTypeChange={vi.fn()}
      />
    );
    expect(screen.getByText("按 2 人算，合计约 ¥12,000")).toBeInTheDocument();
  });

  it("可以清空预算", () => {
    const { onChange } = setup({ value: 12000 });
    fireEvent.click(screen.getByRole("button", { name: "清空" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("未填写时给出引导文案", () => {
    setup();
    expect(screen.getByText(/留空表示暂不确定/)).toBeInTheDocument();
  });
});
