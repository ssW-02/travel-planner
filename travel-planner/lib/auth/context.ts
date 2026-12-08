import { AsyncLocalStorage } from "node:async_hooks";

/**
 * 请求级账号上下文。
 *
 * 路由入口 `route(req, fn)` 验证会话后，把 userId 放进这个上下文；
 * `lib/db.ts` 的数据租户扩展再从上下文里取它给每条查询加上归属过滤。
 * 这样 13 个服务文件、113 处查询不用逐个改签名，也不会漏掉某条更新语句。
 *
 * 上下文为空时不做过滤（脚本、迁移、测试直接调服务层），
 * 而路由层是强制建立的，生产请求永远带着 ownerId。
 */
export type AuthContext = { userId: string };

const globalStore = globalThis as unknown as {
  __tpAuthStorage?: AsyncLocalStorage<AuthContext>;
};

/**
 * 存储放在 globalThis 上：Prisma 客户端会被缓存复用，
 * 如果每个模块实例各建一个 AsyncLocalStorage，缓存的客户端就会读到旧的空上下文，
 * 表现为「突然不按账号隔离了」。dev 的热更新也有同样问题。
 */
const storage =
  globalStore.__tpAuthStorage ?? (globalStore.__tpAuthStorage = new AsyncLocalStorage<AuthContext>());

export function currentUserId(): string | null {
  return storage.getStore()?.userId ?? null;
}

export function runAsUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return storage.run({ userId }, fn);
}
