import type { AiTask } from "@/prisma-client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { describeJsonFailure, parseJsonLoose } from "./json";

export type RunAiTaskOptions<T> = {
  travelId: string;
  taskType: "extract" | "plan";
  inputData: unknown;
  schema: z.ZodType<T>;
  /** retryHint 用于二次尝试时把校验错误回灌给模型 */
  call: (retryHint?: string) => Promise<string>;
  /** 校验前对模型原始输出做归一化（如 category 同义词），避免无谓重试 */
  preprocess?: (raw: unknown) => unknown;
  idempotencyKey?: string;
};

const MAX_ATTEMPTS = 2;

/** 同一旅行同一类任务不允许并发执行，避免重复提交（PRD 9.4） */
export async function assertNoRunningTask(travelId: string, taskType: string) {
  const running = await prisma.aiTask.findFirst({
    where: { travelId, taskType, status: { in: ["pending", "running"] } },
  });
  if (running) {
    throw Errors.conflict("上一次任务还在进行中，请稍候再试");
  }
}

function issuesToMessage(error: z.ZodError): string {
  const first = error.issues[0];
  const path = first.path.join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

export async function runAiTask<T>(
  opts: RunAiTaskOptions<T>
): Promise<{ task: AiTask; data: T; attempts: number }> {
  let task: AiTask;
  try {
    task = await prisma.aiTask.create({
      data: {
        travelId: opts.travelId,
        taskType: opts.taskType,
        status: "pending",
        inputData: JSON.stringify(opts.inputData),
        idempotencyKey: opts.idempotencyKey ?? null,
      },
    });
  } catch {
    throw Errors.conflict("该操作已提交过，请勿重复触发");
  }

  await prisma.aiTask.update({ where: { id: task.id }, data: { status: "running" } });

  let hint: string | undefined;
  let lastError = "AI 未能返回符合要求的内容";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const raw = await opts.call(hint);
      let parsed: unknown;
      try {
        parsed = parseJsonLoose(raw);
      } catch {
        // 区分「被截断」和「根本不是 JSON」，重试提示才有指向性
        throw new Error(describeJsonFailure(raw));
      }
      const prepared = opts.preprocess ? opts.preprocess(parsed) : parsed;
      const result = opts.schema.safeParse(prepared);
      if (!result.success) {
        lastError = issuesToMessage(result.error);
        hint = lastError;
        continue;
      }
      const updated = await prisma.aiTask.update({
        where: { id: task.id },
        data: {
          status: "success",
          resultData: JSON.stringify(result.data),
          completedAt: new Date(),
        },
      });
      return { task: updated, data: result.data, attempts: attempt };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      hint = lastError;
    }
  }

  await prisma.aiTask.update({
    where: { id: task.id },
    data: { status: "failed", errorMessage: lastError, completedAt: new Date() },
  });
  throw Errors.ai(lastError);
}
