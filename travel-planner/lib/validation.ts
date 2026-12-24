import { z } from "zod";
import { isValidDate, isValidTime } from "@/lib/utils";
import { Errors } from "@/lib/errors";
import { isAllowedCoverUrl } from "@/lib/cover";

const dateStr = z
  .string()
  .refine((v) => isValidDate(v), { message: "日期格式应为 YYYY-MM-DD 且必须真实存在" });

const timeStr = z
  .string()
  .refine((v) => isValidTime(v), { message: "时间格式应为 HH:mm" });

/** 封面地址只接受本地图库路径或上传接口返回的地址，挡住任意外链 */
const coverUrlValue = z
  .string()
  .trim()
  .max(500, "封面地址过长")
  .refine(isAllowedCoverUrl, { message: "封面地址无效，请从图库选择或重新上传" })
  .nullable()
  .optional();

export const FIELD_LABELS: Record<string, string> = {
  name: "名称",
  destination: "目的地",
  startDate: "开始日期",
  endDate: "结束日期",
  travelerCount: "出行人数",
  budget: "预算",
  budgetType: "预算类型",
  preferences: "旅行偏好",
  travelPace: "行程节奏",
  specialRequirements: "特殊需求",
  coverUrl: "封面",
  category: "类别",
  travelDate: "日期",
  startTime: "开始时间",
  endTime: "结束时间",
  duration: "停留时间",
  recordType: "记录类型",
  checkInDate: "入住日期",
  checkOutDate: "退房日期",
  userStatus: "资源状态",
  status: "状态",
};

export const travelInputSchema = z.object({
  name: z
    .string({ required_error: "旅行名称不能为空" })
    .trim()
    .min(1, "旅行名称不能为空")
    .max(80, "旅行名称过长"),
  destination: z
    .string({ required_error: "目的地不能为空" })
    .trim()
    .min(1, "目的地不能为空")
    .max(120, "目的地过长"),
  startDate: z
    .string({ required_error: "请选择开始日期" })
    .refine((v) => isValidDate(v), { message: "日期格式应为 YYYY-MM-DD 且必须真实存在" }),
  endDate: z
    .string({ required_error: "请选择结束日期" })
    .refine((v) => isValidDate(v), { message: "日期格式应为 YYYY-MM-DD 且必须真实存在" }),
  travelerCount: z.coerce
    .number({ required_error: "请填写出行人数", invalid_type_error: "出行人数必须是数字" })
    .int("出行人数必须是整数")
    .min(1, "出行人数至少 1 人")
    .max(99, "出行人数最多 99 人"),
  budget: z.coerce.number().min(0, "预算不能为负数").nullable().optional(),
  budgetType: z.enum(["total", "per_person"]).nullable().optional(),
  preferences: z.array(z.string().max(30)).max(10).nullable().optional(),
  travelPace: z.enum(["relaxed", "normal", "packed"]).nullable().optional(),
  specialRequirements: z.string().max(1000).nullable().optional(),
  groupId: z.string().nullable().optional(),
  coverUrl: coverUrlValue,
});

export type TravelInput = z.infer<typeof travelInputSchema>;

export const travelUpdateSchema = travelInputSchema.partial();

export const resourceInputSchema = z.object({
  name: z.string().trim().min(1, "资源名称不能为空").max(120),
  category: z.enum(["attraction", "food", "hotel", "transport", "route", "other"]),
  address: z.string().max(300).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  recommendationReason: z.string().max(1000).nullable().optional(),
  estimatedDuration: z.coerce.number().int().min(0).max(100000).nullable().optional(),
  userStatus: z.enum(["want", "scheduled", "skipped"]).optional(),
});

export const activityInputSchema = z.object({
  title: z.string().trim().min(1, "项目名称不能为空").max(120),
  category: z.enum([
    "attraction",
    "food",
    "hotel",
    "transport",
    "route",
    "rest",
    "other",
  ]),
  travelDate: dateStr,
  startTime: timeStr.nullable().optional(),
  endTime: timeStr.nullable().optional(),
  duration: z.coerce.number().int().min(0).max(100000).nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  status: z.enum(["pending", "confirmed", "done"]).optional(),
  isLocked: z.boolean().optional(),
  resourceId: z.string().nullable().optional(),
});

export const bookingInputSchema = z.object({
  recordType: z.enum(["transport", "hotel"]),
  name: z.string().trim().min(1, "名称不能为空").max(120),
  transportType: z.string().max(40).nullable().optional(),
  departureLocation: z.string().max(120).nullable().optional(),
  arrivalLocation: z.string().max(120).nullable().optional(),
  departureTime: z.string().max(30).nullable().optional(),
  arrivalTime: z.string().max(30).nullable().optional(),
  checkInDate: dateStr.nullable().optional(),
  checkOutDate: dateStr.nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  attachmentPath: z.string().max(500).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

/** 邀请同行者：只按用户名 */
export const shareInviteSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, "用户名至少 2 位")
    .max(20, "用户名最多 20 位"),
});

/** 被邀请人对邀请的回应 */
export const shareRespondSchema = z.object({
  action: z.enum(["accept", "decline"], {
    errorMap: () => ({ message: "只能是接受或拒绝" }),
  }),
});

/** 解析 zod 结果，失败时抛出可直接展示给用户的中文错误 */
export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    const path = first.path.join(".");
    const label = FIELD_LABELS[path] ?? path;
    const message = first.message;
    if (!label || message.includes(label)) throw Errors.invalid(message);
    throw Errors.invalid(`${label}：${message}`);
  }
  return result.data;
}
