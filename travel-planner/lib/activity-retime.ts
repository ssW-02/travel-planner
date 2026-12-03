import { minutesToTime, timeToMinutes } from "@/lib/utils";

/**
 * 「按顺序重排时间」：拖动调整顺序后，把当天的时间也顺延过来。
 *
 * 只靠 sortOrder 是不够的 —— 有开始时间的项目排序由时间决定，
 * 所以拖完必须同时改时间，顺序才真的变了。
 *
 * 规则（尽量贴近日历的直觉）：
 * 1. 沿用当天原有的一组开始时间作为「时间锚点」（升序），拖完后按新顺序依次套用；
 * 2. 每个项目保留自己的时长，起止时间一起平移，不改变「停留多久」；
 * 3. 前一项结束晚于下一锚点时就往后顺延，保证不重叠、顺序稳定；
 * 4. 没填时间的项目也跟着排进来，给它一个从锚点算起的时段。
 */
export const FALLBACK_SLOT_MINUTES = 60;
/** 当天最后一分钟（23:59）。超过这个点就说明排不进当天，整组放弃。 */
const DAY_END_MINUTES = 23 * 60 + 59;

export type RetimableActivity = {
  id: string;
  startTime: string | null;
  endTime: string | null;
  duration: number | null;
};

export type RetimedSlot = {
  id: string;
  startTime: string;
  endTime: string | null;
  durationMinutes: number;
};

/** 项目在当天占用的时长：优先用起止时间算，其次用 duration 字段，最后给个默认值 */
export function activitySlotMinutes(a: RetimableActivity): number {
  const s = timeToMinutes(a.startTime);
  const e = timeToMinutes(a.endTime);
  if (s != null && e != null && e > s) return e - s;
  if (a.duration != null && a.duration > 0) return a.duration;
  return FALLBACK_SLOT_MINUTES;
}

/** 当天是否有任何项目填了开始时间（没有就完全按手动顺序，不应该凭空造时间） */
export function hasAnyStartTime(list: Array<{ startTime: string | null }>): boolean {
  return list.some((a) => timeToMinutes(a.startTime) != null);
}

/**
 * 按给定顺序重算当天的时间。返回 null 表示「排不进当天」，
 * 调用方应保持原时间不变（避免把时间截断到 23:59 这种假数据）。
 */
export function planRetimeByOrder<T extends RetimableActivity>(
  ordered: T[]
): RetimedSlot[] | null {
  if (ordered.length === 0) return [];
  if (!hasAnyStartTime(ordered)) return null;

  const anchors = ordered
    .map((a) => timeToMinutes(a.startTime))
    .filter((m): m is number => m != null)
    .sort((a, b) => a - b);
  const dayStart = anchors[0];

  const slots: RetimedSlot[] = [];
  let cursor: number | null = null;

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    const anchor = anchors[i];
    let start: number;
    if (anchor != null) start = cursor == null ? anchor : Math.max(anchor, cursor);
    else start = cursor == null ? dayStart : cursor;

    const minutes = activitySlotMinutes(item);
    const end = start + minutes;
    if (end > DAY_END_MINUTES) return null;

    slots.push({
      id: item.id,
      startTime: minutesToTime(start),
      // 原本就没有结束时间的项目，不要凭空补一个
      endTime: item.endTime == null && item.duration == null ? null : minutesToTime(end),
      durationMinutes: minutes,
    });
    cursor = end;
  }

  return slots;
}
