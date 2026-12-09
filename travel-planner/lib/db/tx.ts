import { prisma } from "@/lib/db";

/**
 * 交互式事务的统一入口。
 *
 * 本地 SQLite 有真事务；Cloudflare D1 没有 —— @prisma/adapter-d1 遇到
 * `$transaction(async (tx) => ...)` 会直接抛
 * 「Cloudflare D1 does not support interactive transactions」，
 * 线上表现就是整条业务链路 500（确认提取、移动资源、恢复版本都会中招）。
 *
 * 所以这里包一层：能开事务就开（本地 / 自建库），开不了就退化成逐条执行。
 * 退化后失去原子性，因此调用方仍要保证「失败可见」——见 plan.ts 的 applyTx。
 */
const NO_INTERACTIVE_TX = /does not support interactive transactions/i;

type TxRunner = (fn: (tx: any) => Promise<unknown>) => Promise<unknown>;

/** 留一个可替换的入口，测试里能直接模拟 D1 的行为 */
export const txRunner: { run: TxRunner } = {
  run: (fn) => (prisma.$transaction as unknown as TxRunner)(fn),
};

export async function runInTx<T>(work: (tx: any) => Promise<T>): Promise<T> {
  try {
    return (await txRunner.run(work)) as T;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!NO_INTERACTIVE_TX.test(msg)) throw e;
    // D1 分支：第一次调用在开事务阶段就抛了，work 还没跑过，直接顺序执行
    return work(prisma as unknown as never);
  }
}
