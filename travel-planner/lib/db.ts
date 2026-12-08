import { PrismaClient } from "@prisma/client";
import { currentUserId } from "@/lib/auth/context";

/** 自带 ownerId 列的表（顶层实体） */
const DIRECT_OWNER = new Set(["Travel", "TravelGroup"]);

/**
 * 租户过滤：给每条查询补上「只属于当前账号」的条件。
 *
 * 顶层实体直接按 ownerId 过滤；其余表没有这一列，顺着关系往上写：
 * travel 直连挂 { travel: { ownerId } }，再深一层继续往上，Activity → itinerary → travel。
 * 用 AND 合并而不是覆盖，原有 where 语义（尤其是 OR、some/every）不受影响。
 */
function scopeFilter(model: string | undefined, ownerId: string): Record<string, unknown> | null {
  if (!model) return null;
  if (DIRECT_OWNER.has(model)) return { ownerId };
  switch (model) {
    case "Source":
    case "Resource":
    case "Itinerary":
    case "Booking":
    case "PlanVersion":
    case "AiTask":
      return { travel: { ownerId } };
    case "Activity":
      return { itinerary: { travel: { ownerId } } };
    case "ResourceSource":
      return { resource: { travel: { ownerId } } };
    default:
      return null;
  }
}

function withScope(where: unknown, filter: Record<string, unknown>) {
  const base = (where ?? {}) as Record<string, unknown>;
  const existing = base.AND;
  const and = Array.isArray(existing) ? existing : existing ? [existing] : [];
  return { ...base, AND: [...and, filter] };
}

function createClient() {
  const base = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const ownerId = currentUserId();
          const filter = ownerId ? scopeFilter(model, ownerId) : null;
          // 没有请求上下文（脚本、迁移、直接调服务层的测试）时保持原样
          if (!ownerId || !filter) return query(args);

          const next = { ...((args ?? {}) as Record<string, any>) };
          const ownsColumn = DIRECT_OWNER.has(model ?? "");

          if (operation === "create") {
            if (ownsColumn) next.data = { ...(next.data ?? {}), ownerId };
          } else if (operation === "createMany") {
            const rows = Array.isArray(next.data) ? next.data : [next.data];
            const rowsWithOwner = rows.map((row: Record<string, unknown>) =>
              ownsColumn ? { ...row, ownerId } : row
            );
            next.data = Array.isArray(next.data) ? rowsWithOwner : rowsWithOwner[0];
          } else if (operation === "upsert") {
            next.where = withScope(next.where, filter);
            next.create = ownsColumn ? { ...(next.create ?? {}), ownerId } : next.create;
          } else {
            next.where = withScope(next.where, filter);
          }
          return query(next);
        },
      },
    },
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof createClient>;
};

export const prisma = globalForPrisma.prisma ?? createClient();

/**
 * 数据库客户端类型：服务层里既接受 prisma 本体，也接受 $transaction 回调里的 tx，
 * 两者结构一致（tx 只是少了 $extends/$use），用同一个别名最省事。
 */
export type DbClient = Omit<typeof prisma, "$extends" | "$use" | "$connect" | "$disconnect" | "$transaction">;

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
