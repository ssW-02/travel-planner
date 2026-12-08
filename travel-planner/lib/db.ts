import path from "node:path";
import { PrismaD1 } from "@prisma/adapter-d1";
import { PrismaBetterSQLite3 } from "@prisma/adapter-better-sqlite3";
import { getCloudflareContext } from "@opennextjs/cloudflare";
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

/** 租户隔离的查询扩展（Prisma 7 仍支持 $extends，中间件 $use 已被移除） */
const tenantExtension = {
  query: {
    $allModels: {
      async $allOperations({
        model,
        operation,
        args,
        query,
      }: {
        model: string | undefined;
        operation: string;
        args: Record<string, any>;
        query: (args: Record<string, any>) => Promise<unknown>;
      }) {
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
} as const;

/**
 * 取 Cloudflare D1 绑定。
 * Worker 里的模块顶层没有请求上下文，getCloudflareContext 这时候会抛，
 * 所以只能在真正第一次查询时取，并且必须容错。
 */
function cloudflareD1(): unknown {
  try {
    const { env } = getCloudflareContext();
    return (env as unknown as Record<string, unknown> | undefined)?.DB ?? null;
  } catch {
    return null;
  }
}

/**
 * 本地 SQLite 的文件路径。
 *
 * 与 Prisma CLI 的语义保持一致：`file:` 后的相对路径是相对 prisma/schema.prisma
 * 所在目录，而不是进程工作目录。这样 .env 里一份 DATABASE_URL 同时适用于
 * `prisma db push` 和运行时，不会出现「CLI 建在 prisma/data、应用读 data」的错位。
 */
function sqliteFile(): string {
  const raw = (process.env.DATABASE_URL ?? "file:../data/app.db").replace(/^file:/, "");
  if (path.isAbsolute(raw)) return raw;
  return path.resolve(process.cwd(), "prisma", raw);
}

function createClient() {
  const log: "warn"[] | "error"[] =
    process.env.NODE_ENV === "development" ? (["warn"] as const).slice() : (["error"] as const).slice();

  const d1 = cloudflareD1();
  const base = d1
    ? new PrismaClient({ adapter: new PrismaD1(d1 as never), log })
    : new PrismaClient({ adapter: new PrismaBetterSQLite3({ url: sqliteFile() }), log });

  return base.$extends(tenantExtension);
}

type ApiClient = ReturnType<typeof createClient>;

const globalForPrisma = globalThis as unknown as { __tpPrisma?: ApiClient };

function client(): ApiClient {
  // 延迟到第一次查询再连：Worker 启动时尚无请求上下文，读不到 D1 binding
  if (!globalForPrisma.__tpPrisma) globalForPrisma.__tpPrisma = createClient();
  return globalForPrisma.__tpPrisma;
}

/**
 * 对外保持 `prisma.xxx` 的同步调用形态，内部按需初始化。
 * 服务层、路由层、测试都直接 import 这一个对象，调用方式不用改。
 */
export const prisma = new Proxy({} as ApiClient, {
  get(_target, prop) {
    const real = client() as unknown as Record<PropertyKey, unknown>;
    const value = real[prop];
    return typeof value === "function" ? value.bind(real) : value;
  },
});

/**
 * 数据库客户端类型：服务层里既接受 prisma 本体，也接受 $transaction 回调里的 tx，
 * 两者结构一致（tx 只是少了 $extends/$use），用同一个别名最省事。
 */
export type DbClient = Omit<
  ApiClient,
  "$extends" | "$use" | "$connect" | "$disconnect" | "$transaction"
>;
