import { describe, it, expect } from "vitest";
import {
  emptyActivityDraft,
  linkResource,
  type ActivityDraft,
  type ResourceLite,
} from "@/lib/activity-draft";

const temple: ResourceLite = {
  id: "r1",
  name: "清水寺",
  category: "attraction",
  address: "京都府京都市东山区清水1-294",
};
const ramen: ResourceLite = { id: "r2", name: "菊乃井", category: "food", address: null };

function draft(over: Partial<ActivityDraft> = {}): ActivityDraft {
  return { ...emptyActivityDraft, travelDate: "2026-04-01", ...over };
}

describe("问题五 · 关联资源自动带出名称与类型", () => {
  it("名称为空时，名称取资源名，类型跟随资源", () => {
    const next = linkResource(draft({ title: "" }), temple);
    expect(next.title).toBe("清水寺");
    expect(next.category).toBe("attraction");
    expect(next.resourceId).toBe("r1");
  });

  it("类型会随资源的分类改变（景点 → 美食）", () => {
    const next = linkResource(draft({ title: "" }), ramen);
    expect(next.title).toBe("菊乃井");
    expect(next.category).toBe("food");
  });

  it("地址为空时带出资源地址", () => {
    expect(linkResource(draft(), temple).address).toBe(temple.address);
  });

  it("用户已经填了地址就保留用户输入", () => {
    const next = linkResource(draft({ address: "我订的酒店旁边" }), temple);
    expect(next.address).toBe("我订的酒店旁边");
  });

  it("用户手写的名称不会被覆盖", () => {
    const next = linkResource(draft({ title: "早上去看日出" }), temple);
    expect(next.title).toBe("早上去看日出");
    expect(next.category).toBe("attraction");
  });

  it("换关联资源时，仍然沿用自动带的名称会跟着换", () => {
    const first = linkResource(draft({ title: "" }), temple);
    expect(first.title).toBe("清水寺");
    const second = linkResource(first, ramen, temple);
    expect(second.title).toBe("菊乃井");
    expect(second.category).toBe("food");
  });

  it("取消关联时保留已填内容，只清空 resourceId", () => {
    const linked = linkResource(draft({ title: "" }), temple);
    const unlinked = linkResource(linked, null);
    expect(unlinked.resourceId).toBe("");
    expect(unlinked.title).toBe("清水寺");
  });

  it("不会动用户填的时间、备注与状态", () => {
    const before = draft({
      startTime: "09:30",
      endTime: "11:00",
      notes: "带现金",
      status: "confirmed",
    });
    const next = linkResource(before, temple);
    expect(next.startTime).toBe("09:30");
    expect(next.endTime).toBe("11:00");
    expect(next.notes).toBe("带现金");
    expect(next.status).toBe("confirmed");
  });

  it("travelDate 不受影响", () => {
    expect(linkResource(draft(), temple).travelDate).toBe("2026-04-01");
  });
});
