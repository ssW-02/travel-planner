import { z } from "zod";

export const RESOURCE_CATEGORY_VALUES = [
  "attraction",
  "food",
  "hotel",
  "transport",
  "route",
  "other",
] as const;

export const ACTIVITY_CATEGORY_VALUES = [...RESOURCE_CATEGORY_VALUES, "rest"] as const;

export type ResourceCategoryValue = (typeof RESOURCE_CATEGORY_VALUES)[number];
export type ActivityCategoryValue = (typeof ACTIVITY_CATEGORY_VALUES)[number];

/**
 * 模型（尤其视觉模型）经常把 category 写成同义词：restaurant、sightseeing、ryokan…
 * 一个词不对就让整批识别结果作废，代价太大，所以校验前先归一化。
 */
const CATEGORY_ALIASES: Record<string, string> = {
  restaurant: "food",
  dining: "food",
  cafe: "food",
  meal: "food",
  bar: "food",
  market: "food",
  sightseeing: "attraction",
  temple: "attraction",
  shrine: "attraction",
  museum: "attraction",
  park: "attraction",
  landmark: "attraction",
  scenic: "attraction",
  spot: "attraction",
  activity: "attraction",
  hotel: "hotel",
  lodging: "hotel",
  ryokan: "hotel",
  hostel: "hotel",
  accommodation: "hotel",
  transport: "transport",
  transit: "transport",
  train: "transport",
  flight: "transport",
  bus: "transport",
  route: "route",
  walking: "route",
  walk: "route",
  rest: "rest",
  break: "rest",
  leisure: "rest",
};

export function coerceCategory(value: unknown, allowed: readonly string[]): string {
  const key = String(value ?? "").trim().toLowerCase();
  if (allowed.includes(key)) return key;
  const alias = CATEGORY_ALIASES[key];
  if (alias && allowed.includes(alias)) return alias;
  return "other";
}

/** 深度遍历任意模型输出，把 category 字段归一到合法枚举 */
export function coerceCategories(
  raw: unknown,
  allowed: readonly string[] = ACTIVITY_CATEGORY_VALUES
): unknown {
  if (Array.isArray(raw)) return raw.map((v) => coerceCategories(v, allowed));
  if (raw && typeof raw === "object") {
    const src = raw as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(src)) {
      out[k] =
        k === "category" && typeof v === "string"
          ? coerceCategory(v, allowed)
          : coerceCategories(v, allowed);
    }
    return out;
  }
  return raw;
}

const nullableText = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v == null || v.trim() === "" ? null : v.trim()));

/** 模型输出的单条识别结果 */
export const extractedItemSchema = z.object({
  name: z.string().min(1, "资源名称不能为空").max(120),
  category: z.enum(RESOURCE_CATEGORY_VALUES).default("other"),
  address: nullableText(300),
  description: nullableText(2000),
  recommendation_reason: nullableText(1000),
  estimated_duration_min: z
    .number()
    .int()
    .min(0)
    .max(100000)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  quote: nullableText(500),
  confidence: z.number().min(0).max(1).nullable().optional(),
});

export const extractionResultSchema = z.object({
  resources: z.array(extractedItemSchema),
  warnings: z.array(z.string()).optional().default([]),
});

/** 领域类型：下游一律使用这些显式类型，不依赖 z.infer 的可选性推断 */
export type ExtractedItem = {
  name: string;
  category: ResourceCategoryValue;
  address: string | null;
  description: string | null;
  recommendationReason: string | null;
  estimatedDuration: number | null;
  quote: string | null;
  confidence: number | null;
};

export type RawExtractedItem = {
  name: string;
  category?: ResourceCategoryValue;
  address?: string | null;
  description?: string | null;
  recommendation_reason?: string | null;
  estimated_duration_min?: number | null;
  quote?: string | null;
  confidence?: number | null;
};

export function toExtractedItem(raw: RawExtractedItem): ExtractedItem {
  return {
    name: raw.name.trim(),
    category: raw.category ?? "other",
    address: raw.address ?? null,
    description: raw.description ?? null,
    recommendationReason: raw.recommendation_reason ?? null,
    estimatedDuration: raw.estimated_duration_min ?? null,
    quote: raw.quote ?? null,
    confidence: raw.confidence ?? null,
  };
}

/** 行程生成中单个项目的输出 */
export const proposedActivitySchema = z.object({
  existing_activity_id: z.string().nullable().optional().default(null),
  resource_id: z.string().nullable().optional().default(null),
  title: z.string().min(1).max(120),
  category: z.enum(ACTIVITY_CATEGORY_VALUES).default("other"),
  start_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional()
    .default(null),
  end_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional()
    .default(null),
  duration_min: z.number().int().min(0).max(100000).nullable().optional().default(null),
  address: nullableText(300),
  transport_suggestion: nullableText(300),
  reason: nullableText(500),
  status: z.enum(["pending", "confirmed", "done"]).optional().default("pending"),
});

export const proposedDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  theme: nullableText(80),
  activities: z.array(proposedActivitySchema),
});

export const proposalSchema = z.object({
  name: z.string().min(1).max(80),
  description: nullableText(1000),
  days: z.array(proposedDaySchema).min(1),
  pending_questions: z.array(z.string()).optional().default([]),
  not_scheduled: z
    .array(
      z.object({
        resource_id: z.string().nullable().optional(),
        title: z.string(),
        reason: z.string(),
      })
    )
    .optional()
    .default([]),
});

export const planResultSchema = z.object({
  proposals: z.array(proposalSchema).min(1).max(2),
});

export type ProposedActivity = {
  existing_activity_id: string | null;
  resource_id: string | null;
  title: string;
  category: ActivityCategoryValue;
  start_time: string | null;
  end_time: string | null;
  duration_min: number | null;
  address: string | null;
  transport_suggestion: string | null;
  reason: string | null;
  status: "pending" | "confirmed" | "done";
};

export type ProposedDay = {
  date: string;
  theme: string | null;
  activities: ProposedActivity[];
};

export type PlanProposal = {
  name: string;
  description: string | null;
  days: ProposedDay[];
  pending_questions: string[];
  not_scheduled: Array<{ resource_id: string | null; title: string; reason: string }>;
};

export type PlanResult = { proposals: PlanProposal[] };

/**
 * Zod 已补齐默认值，这里把解析结果收敛成显式领域类型。
 * 这是唯一允许的类型断言边界：输入来自不可信的模型输出，必须先过 schema。
 */
export function normalizePlanResult(parsed: unknown): PlanResult {
  const raw = parsed as { proposals?: unknown };
  const proposals = Array.isArray(raw?.proposals) ? raw.proposals : [];
  return {
    proposals: proposals.map((p) => {
      const proposal = p as Record<string, unknown>;
      const days = Array.isArray(proposal.days) ? proposal.days : [];
      return {
        name: String(proposal.name ?? "未命名方案"),
        description: (proposal.description as string | null) ?? null,
        pending_questions: Array.isArray(proposal.pending_questions)
          ? (proposal.pending_questions as string[])
          : [],
        not_scheduled: Array.isArray(proposal.not_scheduled)
          ? (proposal.not_scheduled as PlanProposal["not_scheduled"])
          : [],
        days: days.map((d) => {
          const day = d as Record<string, unknown>;
          const acts = Array.isArray(day.activities) ? day.activities : [];
          return {
            date: String(day.date ?? ""),
            theme: (day.theme as string | null) ?? null,
            activities: acts.map((a) => {
              const act = a as Record<string, unknown>;
              return {
                existing_activity_id: (act.existing_activity_id as string | null) ?? null,
                resource_id: (act.resource_id as string | null) ?? null,
                title: String(act.title ?? ""),
                category: (act.category as ProposedActivity["category"]) ?? "other",
                start_time: (act.start_time as string | null) ?? null,
                end_time: (act.end_time as string | null) ?? null,
                duration_min: (act.duration_min as number | null) ?? null,
                address: (act.address as string | null) ?? null,
                transport_suggestion: (act.transport_suggestion as string | null) ?? null,
                reason: (act.reason as string | null) ?? null,
                status: (act.status as ProposedActivity["status"]) ?? "pending",
              };
            }),
          };
        }),
      };
    }),
  };
}
