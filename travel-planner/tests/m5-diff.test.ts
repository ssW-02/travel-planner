import { describe, it, expect } from "vitest";
import {
  computeDiff,
  defaultAcceptedIds,
  flattenProposal,
  type ActivitySnapshot,
  type ProposedWithDate,
} from "@/lib/ai/diff";

function snap(over: Partial<ActivitySnapshot> & { id: string }): ActivitySnapshot {
  return {
    title: "清水寺",
    category: "attraction",
    travelDate: "2026-04-01",
    startTime: "09:00",
    endTime: "10:30",
    duration: 90,
    address: null,
    notes: null,
    status: "pending",
    isLocked: false,
    sortOrder: 0,
    resourceId: null,
    reason: null,
    transportSuggestion: null,
    ...over,
  };
}

function prop(over: Partial<ProposedWithDate> & { title: string }): ProposedWithDate {
  return {
    existing_activity_id: null,
    resource_id: null,
    category: "attraction",
    start_time: "09:00",
    end_time: "10:30",
    duration_min: 90,
    address: null,
    transport_suggestion: null,
    reason: null,
    status: "pending",
    date: "2026-04-01",
    ...over,
  };
}

describe("M5 · 差异计算：五类变化", () => {
  it("识别新增项目", () => {
    const diff = computeDiff([], [prop({ title: "清水寺" })]);
    expect(diff.entries[0].type).toBe("added");
    expect(diff.summary.added).toBe(1);
    expect(diff.hasChanges).toBe(true);
  });

  it("识别删除项目", () => {
    const diff = computeDiff([snap({ id: "a1" })], []);
    expect(diff.entries[0].type).toBe("removed");
    expect(diff.entries[0].before?.id).toBe("a1");
  });

  it("识别时间变化", () => {
    const diff = computeDiff(
      [snap({ id: "a1" })],
      [prop({ title: "清水寺", existing_activity_id: "a1", start_time: "10:00" })]
    );
    expect(diff.entries[0].type).toBe("time_changed");
    expect(diff.entries[0].changedFields).toContain("日期或时间");
  });

  it("识别跨天移动也算时间变化", () => {
    const diff = computeDiff(
      [snap({ id: "a1" })],
      [prop({ title: "清水寺", existing_activity_id: "a1", date: "2026-04-02" })]
    );
    expect(diff.entries[0].type).toBe("time_changed");
  });

  it("识别内容变化", () => {
    const diff = computeDiff(
      [snap({ id: "a1" })],
      [prop({ title: "清水寺（夜間参拜）", existing_activity_id: "a1" })]
    );
    expect(diff.entries[0].type).toBe("content_changed");
    expect(diff.entries[0].changedFields).toContain("名称");
  });

  it("完全相同判定为保留", () => {
    const diff = computeDiff(
      [snap({ id: "a1" })],
      [prop({ title: "清水寺", existing_activity_id: "a1" })]
    );
    expect(diff.entries[0].type).toBe("unchanged");
    expect(diff.hasChanges).toBe(false);
  });

  it("状态与排序变化不算内容变化（不应覆盖用户的确认状态）", () => {
    const diff = computeDiff(
      [snap({ id: "a1", status: "confirmed", sortOrder: 300 })],
      [prop({ title: "清水寺", existing_activity_id: "a1", status: "pending" })]
    );
    expect(diff.entries[0].type).toBe("unchanged");
  });

  it("不存在的 existing_activity_id 视为新增而不是崩溃", () => {
    const diff = computeDiff([], [prop({ title: "新项目", existing_activity_id: "ghost" })]);
    expect(diff.entries[0].type).toBe("added");
  });
});

describe("M5 · 锁定保护", () => {
  it("锁定项目被修改时标记为阻塞", () => {
    const diff = computeDiff(
      [snap({ id: "a1", isLocked: true })],
      [prop({ title: "清水寺", existing_activity_id: "a1", start_time: "15:00" })]
    );
    const e = diff.entries[0];
    expect(e.blocked).toBe(true);
    expect(e.locked).toBe(true);
    expect(e.blockedReason).toMatch(/锁定/);
    expect(diff.blockedCount).toBe(1);
  });

  it("锁定项目被提议删除时标记为阻塞", () => {
    const diff = computeDiff([snap({ id: "a1", isLocked: true })], []);
    expect(diff.entries[0].blocked).toBe(true);
    expect(diff.entries[0].type).toBe("removed");
  });

  it("锁定项目保持原样时不算阻塞", () => {
    const diff = computeDiff(
      [snap({ id: "a1", isLocked: true })],
      [prop({ title: "清水寺", existing_activity_id: "a1" })]
    );
    expect(diff.entries[0].blocked).toBe(false);
    expect(diff.entries[0].type).toBe("unchanged");
  });

  it("默认勾选不含删除项与阻塞项", () => {
    const diff = computeDiff(
      [
        snap({ id: "a1", isLocked: true }),
        snap({ id: "a2", title: "金阁寺" }),
        snap({ id: "a3", title: "伏见稻荷", travelDate: "2026-04-02" }),
      ],
      [
        prop({ title: "清水寺", existing_activity_id: "a1", start_time: "18:00" }),
        prop({ title: "金阁寺", existing_activity_id: "a2" }),
        prop({ title: "新项目", date: "2026-04-03" }),
      ]
    );
    const accepted = defaultAcceptedIds(diff);
    expect(accepted).toContain("new:2026-04-03:2");
    expect(accepted.some((id) => id === "act:a3")).toBe(false);
    expect(accepted.some((id) => id === "act:a1")).toBe(false);
  });
});

describe("M5 · 差异结果整理", () => {
  it("按日期分组并按时间排序", () => {
    const diff = computeDiff(
      [],
      [
        prop({ title: "晚间项目", date: "2026-04-02", start_time: "19:00", end_time: "21:00" }),
        prop({ title: "早间项目", date: "2026-04-01", start_time: "08:00", end_time: "09:00" }),
        prop({ title: "上午项目", date: "2026-04-01", start_time: "10:00", end_time: "11:00" }),
      ]
    );
    expect(diff.byDate).toHaveLength(2);
    expect(diff.byDate[0].date).toBe("2026-04-01");
    expect(diff.byDate[0].entries.map((e) => e.after?.title)).toEqual(["早间项目", "上午项目"]);
  });

  it("汇总数正确", () => {
    const diff = computeDiff(
      [snap({ id: "a1" }), snap({ id: "a2", title: "金阁寺" })],
      [prop({ title: "清水寺", existing_activity_id: "a1" }), prop({ title: "新项目" })]
    );
    expect(diff.summary).toEqual({
      added: 1,
      removed: 1,
      time_changed: 0,
      content_changed: 0,
      unchanged: 1,
    });
  });

  it("把方案展开为带日期的扁平列表", () => {
    const flat = flattenProposal([
      { date: "2026-04-01", activities: [prop({ title: "A" }), prop({ title: "B" })] },
      { date: "2026-04-02", activities: [prop({ title: "C" })] },
    ]);
    expect(flat).toHaveLength(3);
    expect(flat[2].date).toBe("2026-04-02");
  });
});
