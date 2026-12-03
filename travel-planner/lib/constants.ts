export const RESOURCE_CATEGORIES = [
  { value: "attraction", label: "景点", icon: "🏛" },
  { value: "food", label: "美食", icon: "🍜" },
  { value: "hotel", label: "酒店", icon: "🏨" },
  { value: "transport", label: "交通", icon: "🚄" },
  { value: "route", label: "路线", icon: "🗺" },
  { value: "other", label: "其他", icon: "📌" },
] as const;

export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number]["value"];

export const ACTIVITY_CATEGORIES = [
  ...RESOURCE_CATEGORIES,
  { value: "rest", label: "休息", icon: "☕" },
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]["value"];

export function categoryLabel(value: string): string {
  return ACTIVITY_CATEGORIES.find((c) => c.value === value)?.label ?? "其他";
}

export function categoryIcon(value: string): string {
  return ACTIVITY_CATEGORIES.find((c) => c.value === value)?.icon ?? "📌";
}

export const USER_STATUSES = [
  { value: "want", label: "想去", tone: "accent" },
  { value: "scheduled", label: "已安排", tone: "ok" },
  { value: "skipped", label: "暂不考虑", tone: "muted" },
] as const;

export type UserStatus = (typeof USER_STATUSES)[number]["value"];

export function userStatusLabel(v: string): string {
  return USER_STATUSES.find((s) => s.value === v)?.label ?? "想去";
}

export const ACTIVITY_STATUSES = [
  { value: "pending", label: "待确认" },
  { value: "confirmed", label: "已确认" },
  { value: "done", label: "已完成" },
] as const;

export function activityStatusLabel(v: string): string {
  return ACTIVITY_STATUSES.find((s) => s.value === v)?.label ?? "待确认";
}

export const SOURCE_STATUSES = [
  { value: "pending", label: "待识别" },
  { value: "extracting", label: "识别中" },
  { value: "reviewing", label: "待确认" },
  { value: "done", label: "已完成" },
  { value: "failed", label: "识别失败" },
] as const;

export function sourceStatusLabel(v: string): string {
  return SOURCE_STATUSES.find((s) => s.value === v)?.label ?? v;
}

export const TRAVEL_PACES = [
  { value: "relaxed", label: "轻松" },
  { value: "normal", label: "适中" },
  { value: "packed", label: "紧凑" },
] as const;

export function paceLabel(v: string | null | undefined): string {
  if (!v) return "未设置";
  return TRAVEL_PACES.find((p) => p.value === v)?.label ?? v;
}

export const PREFERENCE_OPTIONS = [
  "景点为主",
  "美食为主",
  "景点与美食兼顾",
  "自然风光",
  "人文历史",
  "购物",
  "其他",
] as const;

export const DIFF_TYPES = [
  { value: "added", label: "新增", tone: "ok" },
  { value: "removed", label: "删除", tone: "danger" },
  { value: "time_changed", label: "时间变化", tone: "warn" },
  { value: "content_changed", label: "内容变化", tone: "accent" },
  { value: "unchanged", label: "保留", tone: "muted" },
] as const;

/**
 * 分组图标：只存 key，渲染时映射到 lucide 组件。
 * 用字符串而不是组件，是为了能安全落库、也方便以后换图标库。
 */
export const GROUP_ICONS = [
  { value: "folder", label: "文件夹" },
  { value: "plane", label: "飞机" },
  { value: "mountain", label: "山川" },
  { value: "building", label: "城市" },
  { value: "heart", label: "心愿" },
  { value: "users", label: "同行" },
  { value: "briefcase", label: "出差" },
  { value: "palmtree", label: "度假" },
] as const;

export type GroupIconKey = (typeof GROUP_ICONS)[number]["value"];

export function isGroupIcon(v: unknown): v is GroupIconKey {
  return typeof v === "string" && GROUP_ICONS.some((g) => g.value === v);
}
