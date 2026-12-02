import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { enumerateDates, formatDateCN, normalizeName, safeJson } from "@/lib/utils";
import { getDefaultClient, type AiClient } from "@/lib/ai/client";
import { PLAN_SYSTEM_PROMPT, buildPlanUserPrompt } from "@/lib/ai/prompts";
import {
  ACTIVITY_CATEGORY_VALUES,
  coerceCategories,
  normalizePlanResult,
  planResultSchema,
  type PlanProposal,
  type ProposedActivity,
  type ProposedDay,
} from "@/lib/ai/schemas";
import { assertNoRunningTask, runAiTask } from "@/lib/ai/runner";
import {
  computeDiff,
  defaultAcceptedIds,
  flattenProposal,
  type ActivitySnapshot,
  type DiffResult,
  type ProposedWithDate,
} from "@/lib/ai/diff";
import { createSnapshot, ensureSnapshotCurrent } from "./version";
import { getTravelOrThrow, serializeTravel } from "./travel";
import { getActiveItinerary } from "./itinerary";

const PACE_LIMIT: Record<string, number> = { relaxed: 3, normal: 5, packed: 8 };

function toSnapshot(a: {
  id: string;
  title: string;
  category: string;
  travelDate: string;
  startTime: string | null;
  endTime: string | null;
  duration: number | null;
  address: string | null;
  notes: string | null;
  status: string;
  isLocked: boolean;
  sortOrder: number;
  resourceId: string | null;
  reason: string | null;
  transportSuggestion: string | null;
}): ActivitySnapshot {
  return { ...a };
}

export { getActiveItinerary };

export type GeneratePlanResult = {
  taskId: string;
  proposals: PlanProposal[];
  warnings: string[];
  dates: string[];
  hasActiveItinerary: boolean;
};

/**
 * 生成行程方案。结果只写入 ai_tasks.result_data（暂存区），不触碰正式行程。
 */
export async function generatePlan(
  travelId: string,
  opts: { client?: AiClient; instruction?: string } = {}
): Promise<GeneratePlanResult> {
  const travel = await getTravelOrThrow(travelId);
  const dates = enumerateDates(travel.startDate, travel.endDate);
  if (dates.length === 0) throw Errors.invalid("旅行日期区间无效，请先修正基础信息");

  const [wantResources, bookings, active] = await Promise.all([
    prisma.resource.findMany({
      where: { travelId, userStatus: "want" },
      orderBy: { createdAt: "asc" },
    }),
    prisma.booking.findMany({ where: { travelId }, orderBy: { createdAt: "asc" } }),
    getActiveItinerary(travelId),
  ]);

  if (wantResources.length === 0 && !active) {
    throw Errors.invalid("还没有标记为「想去」的资源，请先在资源库中标记后再生成行程");
  }

  await assertNoRunningTask(travelId, "plan");
  const client = opts.client ?? getDefaultClient();
  const travelDTO = serializeTravel(travel);

  const bookingSummaries = bookings.map((b) => ({
    recordType: b.recordType,
    summary:
      b.recordType === "hotel"
        ? `住宿：${b.name}｜${b.checkInDate ?? "?"} 入住，${b.checkOutDate ?? "?"} 退房${
            b.address ? `｜${b.address}` : ""
          }`
        : `交通：${b.transportType ?? "交通"} ${b.name}｜${b.departureLocation ?? "?"} → ${
            b.arrivalLocation ?? "?"
          }｜${b.departureTime ?? "?"} 出发，${b.arrivalTime ?? "?"} 到达`,
  }));

  const currentActivities = active?.activities ?? [];

  const defaultUser = buildPlanUserPrompt({
    travel: {
      name: travelDTO.name,
      destination: travelDTO.destination,
      startDate: travelDTO.startDate,
      endDate: travelDTO.endDate,
      travelerCount: travelDTO.travelerCount,
      budget: travelDTO.budget,
      budgetType: travelDTO.budgetType,
      preferences: travelDTO.preferences,
      travelPace: travelDTO.travelPace,
      specialRequirements: travelDTO.specialRequirements,
    },
    dates,
    resources: wantResources.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      address: r.address,
      description: r.description,
    })),
    bookings: bookingSummaries,
    currentActivities: currentActivities.map((a) => ({
      id: a.id,
      title: a.title,
      travelDate: a.travelDate,
      startTime: a.startTime,
      endTime: a.endTime,
      category: a.category,
      isLocked: a.isLocked,
      resourceId: a.resourceId,
    })),
  });

  const user =
    opts.instruction && opts.instruction.trim()
      ? `${defaultUser}\n\n【用户本次的额外要求】\n${opts.instruction.trim()}`
      : defaultUser;

  const { task, data } = await runAiTask({
    travelId,
    taskType: "plan",
    inputData: {
      travelId,
      dates,
      resourceIds: wantResources.map((r) => r.id),
      currentActivityIds: currentActivities.map((a) => a.id),
      instruction: opts.instruction ?? null,
    },
    schema: planResultSchema,
    preprocess: (raw) => coerceCategories(raw, ACTIVITY_CATEGORY_VALUES),
    call: (hint) =>
      client.chat({
        system: PLAN_SYSTEM_PROMPT,
        user,
        retryHint: hint,
      }),
  });

  // 可引用的资源 = 想去 + 当前行程里已经关联的资源。
  // 应用方案后资源会从 want 变成 scheduled，若只放行 want，模型原样保留旧项目时
  // 其 resource_id 会被判为非法并清空，差异页就会凭空多出「关联资源变更」。
  const resourceIds = new Set<string>([
    ...wantResources.map((r) => r.id),
    ...currentActivities.map((a) => a.resourceId).filter((id): id is string => !!id),
  ]);
  const currentById = new Map(currentActivities.map((a) => [a.id, a]));
  const { proposals, warnings } = sanitizeProposals(normalizePlanResult(data).proposals, {
    dates,
    resourceIds,
    currentById,
    pace: travel.travelPace,
  });

  await prisma.aiTask.update({
    where: { id: task.id },
    data: { resultData: JSON.stringify({ proposals }) },
  });

  return {
    taskId: task.id,
    proposals,
    warnings,
    dates,
    hasActiveItinerary: !!active,
  };
}

/** 模型输出不可信：日期、资源归属、锁定保护、重复项都要在服务端再校一遍 */
export function sanitizeProposals(
  proposals: PlanProposal[],
  ctx: {
    dates: string[];
    resourceIds: Set<string>;
    currentById: Map<string, { id: string; title: string; category: string; travelDate: string; startTime: string | null; endTime: string | null; address: string | null; isLocked: boolean }>;
    pace: string | null;
  }
): { proposals: PlanProposal[]; warnings: string[] } {
  const dateSet = new Set(ctx.dates);
  const warnings: string[] = [];

  const cleaned = proposals.map((p) => {
    const days: ProposedDay[] = [];

    for (const day of p.days) {
      if (!dateSet.has(day.date)) {
        warnings.push(`方案「${p.name}」包含旅行区间外的日期 ${day.date}，已忽略该天安排`);
        continue;
      }

      const seen = new Set<string>();
      const activities: ProposedActivity[] = [];

      for (const raw of day.activities) {
        const a: ProposedActivity = { ...raw };

        if (a.resource_id && !ctx.resourceIds.has(a.resource_id)) a.resource_id = null;

        const existing = a.existing_activity_id ? ctx.currentById.get(a.existing_activity_id) : null;
        if (a.existing_activity_id && !existing) a.existing_activity_id = null;

        if (existing?.isLocked) {
          // 保留 AI 的原始提议，让差异页能显示「AI 想改成什么」；
          // 该条会在 diff 中标记为 blocked，apply 阶段绝不会落库。
          const drifted: string[] = [];
          if (a.title !== existing.title) drifted.push("名称");
          if (a.category !== existing.category) drifted.push("类型");
          if (day.date !== existing.travelDate) drifted.push("日期");
          if ((a.start_time ?? null) !== (existing.startTime ?? null)) drifted.push("开始时间");
          if ((a.end_time ?? null) !== (existing.endTime ?? null)) drifted.push("结束时间");
          if (drifted.length > 0) {
            warnings.push(
              `锁定项目「${existing.title}」被 AI 尝试修改（${drifted.join("、")}），该修改不会被应用`
            );
          }
        }

        const key = `${normalizeName(a.title)}`;
        if (seen.has(key)) {
          warnings.push(`第 ${a.start_time ?? ""} 项「${a.title}」重复出现，已忽略后一条`);
          continue;
        }
        seen.add(key);
        activities.push(a);
      }

      const limit = ctx.pace ? PACE_LIMIT[ctx.pace] : undefined;
      if (limit && activities.length > limit) {
        warnings.push(
          `${formatDateCN(day.date)}安排了 ${activities.length} 项，超过「${ctx.pace === "relaxed" ? "轻松" : ctx.pace === "packed" ? "紧凑" : "适中"}」节奏建议的 ${limit} 项`
        );
      }

      days.push({ ...day, activities });
    }

    const covered = new Set(days.map((d) => d.date));
    const missing = ctx.dates.filter((d) => !covered.has(d));
    if (missing.length > 0) {
      warnings.push(
        `方案「${p.name}」未安排：${missing.map((d) => formatDateCN(d)).join("、")}`
      );
    }

    return { ...p, days };
  });

  return { proposals: cleaned, warnings };
}

async function loadTaskOrThrow(taskId: string) {
  const task = await prisma.aiTask.findUnique({ where: { id: taskId } });
  if (!task) throw Errors.notFound("AI 任务");
  if (task.status !== "success") throw Errors.invalid("该方案尚未生成完成或已失效");
  const data = normalizePlanResult(safeJson<unknown>(task.resultData, null));
  if (!data.proposals.length) throw Errors.invalid("该方案没有可用的内容");
  return { task, proposals: data.proposals };
}

export async function getProposalDiff(taskId: string, proposalIndex = 0) {
  const { task, proposals } = await loadTaskOrThrow(taskId);
  const proposal = proposals[proposalIndex];
  if (!proposal) throw Errors.notFound("方案");

  const active = await getActiveItinerary(task.travelId);
  const current = (active?.activities ?? []).map(toSnapshot);
  const proposed = flattenProposal(proposal.days);

  const diff = computeDiff(current, proposed);
  return {
    taskId,
    proposalIndex,
    proposal,
    diff,
    defaultAccepted: defaultAcceptedIds(diff),
    hasActiveItinerary: !!active,
    itineraryId: active?.id ?? null,
  };
}

function sortOrderFor(date: string, index: number) {
  return index * 100;
}

export type ApplyResult = {
  itineraryId: string;
  created: boolean;
  applied: number;
  skippedLocked: number;
  acceptedCount: number;
};

/**
 * 应用方案/差异。
 * - 没有正式行程：直接建 active 行程并写快照
 * - 已有正式行程：只应用用户勾选的变化，锁定的永不修改，先存档再写
 */
export async function applyProposal(
  taskId: string,
  opts: { proposalIndex?: number; acceptedChangeIds?: string[] } = {}
): Promise<ApplyResult> {
  const proposalIndex = opts.proposalIndex ?? 0;
  const { task, proposals } = await loadTaskOrThrow(taskId);
  const proposal = proposals[proposalIndex];
  if (!proposal) throw Errors.notFound("方案");

  const active = await getActiveItinerary(task.travelId);
  const current = (active?.activities ?? []).map(toSnapshot);
  const proposed = flattenProposal(proposal.days);
  const diff = computeDiff(current, proposed);

  const acceptedSet = new Set(
    opts.acceptedChangeIds ?? defaultAcceptedIds(diff)
  );
  const toApply = diff.entries.filter(
    (e) => acceptedSet.has(e.changeId) && !e.blocked && e.type !== "unchanged"
  );
  const skippedLocked = diff.entries.filter(
    (e) => acceptedSet.has(e.changeId) && e.blocked
  ).length;

  const notesJson = JSON.stringify(proposal.pending_questions ?? []);

  if (!active) {
    const result = await prisma.$transaction(async (tx) => {
      const itinerary = await tx.itinerary.create({
        data: {
          travelId: task.travelId,
          name: proposal.name,
          description: proposal.description ?? null,
          status: "active",
          planNotes: notesJson,
        },
      });

      let order = 0;
      for (const day of proposal.days) {
        order = 0;
        for (const a of day.activities) {
          await tx.activity.create({
            data: {
              itineraryId: itinerary.id,
              resourceId: a.resource_id ?? null,
              title: a.title,
              category: a.category,
              travelDate: day.date,
              startTime: a.start_time ?? null,
              endTime: a.end_time ?? null,
              duration: a.duration_min ?? null,
              address: a.address ?? null,
              status: a.status ?? "pending",
              sortOrder: sortOrderFor(day.date, order++),
              reason: a.reason ?? null,
              transportSuggestion: a.transport_suggestion ?? null,
            },
          });
        }
      }

      await createSnapshot(
        task.travelId,
        itinerary.id,
        "initial",
        `首次生成正式行程：${proposal.name}`,
        tx
      );

      return itinerary;
    });

    await syncResourceStatuses(task.travelId);
    await prisma.aiTask.update({ where: { id: taskId }, data: { status: "applied" } });

    return {
      itineraryId: result.id,
      created: true,
      applied: proposed.length,
      skippedLocked: 0,
      acceptedCount: proposed.length,
    };
  }

  if (toApply.length === 0) {
    return {
      itineraryId: active.id,
      created: false,
      applied: 0,
      skippedLocked,
      acceptedCount: acceptedSet.size,
    };
  }

  await prisma.$transaction(async (tx) => {
    await ensureSnapshotCurrent(task.travelId, active.id, tx);

    for (const entry of toApply) {
      if (entry.type === "removed" && entry.before) {
        await tx.activity.delete({ where: { id: entry.before.id } });
        continue;
      }

      if (entry.type === "added" && entry.after) {
        const count = await tx.activity.count({
          where: { itineraryId: active.id, travelDate: entry.date },
        });
        await tx.activity.create({
          data: {
            itineraryId: active.id,
            resourceId: entry.after.resource_id ?? null,
            title: entry.after.title,
            category: entry.after.category,
            travelDate: entry.date,
            startTime: entry.after.start_time ?? null,
            endTime: entry.after.end_time ?? null,
            duration: entry.after.duration_min ?? null,
            address: entry.after.address ?? null,
            status: entry.after.status ?? "pending",
            sortOrder: sortOrderFor(entry.date, count),
            reason: entry.after.reason ?? null,
            transportSuggestion: entry.after.transport_suggestion ?? null,
          },
        });
        continue;
      }

      if ((entry.type === "time_changed" || entry.type === "content_changed") && entry.before && entry.after) {
        await tx.activity.update({
          where: { id: entry.before.id },
          data: {
            title: entry.after.title,
            category: entry.after.category,
            travelDate: entry.date,
            startTime: entry.after.start_time ?? null,
            endTime: entry.after.end_time ?? null,
            duration: entry.after.duration_min ?? null,
            address: entry.after.address ?? null,
            resourceId: entry.after.resource_id ?? null,
            reason: entry.after.reason ?? null,
            transportSuggestion: entry.after.transport_suggestion ?? null,
          },
        });
      }
    }

    await tx.itinerary.update({
      where: { id: active.id },
      data: { planNotes: notesJson },
    });

    await createSnapshot(
      task.travelId,
      active.id,
      "apply_diff",
      `应用 AI 调整（${toApply.length} 项变化）`,
      tx
    );
  });

  await renumberSortOrders(active.id);
  await syncResourceStatuses(task.travelId);
  await prisma.aiTask.update({ where: { id: taskId }, data: { status: "applied" } });

  return {
    itineraryId: active.id,
    created: false,
    applied: toApply.length,
    skippedLocked,
    acceptedCount: acceptedSet.size,
  };
}

/** 放弃本次更新：正式数据零改动 */
export async function discardProposal(taskId: string) {
  const task = await prisma.aiTask.findUnique({ where: { id: taskId } });
  if (!task) throw Errors.notFound("AI 任务");
  await prisma.aiTask.update({ where: { id: taskId }, data: { status: "discarded" } });
  return { discarded: true };
}

/** 被安排进行程的资源标记为「已安排」 */
async function syncResourceStatuses(travelId: string) {
  const linked = await prisma.activity.findMany({
    where: { itinerary: { travelId }, resourceId: { not: null } },
    select: { resourceId: true },
  });
  const ids = [...new Set(linked.map((l) => l.resourceId!))];
  if (ids.length === 0) return;
  await prisma.resource.updateMany({
    where: { id: { in: ids }, userStatus: "want" },
    data: { userStatus: "scheduled" },
  });
}

async function renumberSortOrders(itineraryId: string) {
  const acts = await prisma.activity.findMany({
    where: { itineraryId },
    orderBy: [{ travelDate: "asc" }, { startTime: "asc" }, { sortOrder: "asc" }],
  });
  const counters = new Map<string, number>();
  for (const a of acts) {
    const n = counters.get(a.travelDate) ?? 0;
    counters.set(a.travelDate, n + 1);
    const next = n * 100;
    if (a.sortOrder !== next) {
      await prisma.activity.update({ where: { id: a.id }, data: { sortOrder: next } });
    }
  }
}

export async function getTask(taskId: string) {
  const task = await prisma.aiTask.findUnique({ where: { id: taskId } });
  if (!task) throw Errors.notFound("AI 任务");
  return task;
}
