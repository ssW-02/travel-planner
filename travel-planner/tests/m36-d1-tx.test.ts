import { afterEach, describe, expect, it, vi } from "vitest";

import { prisma } from "@/lib/db";
import { runInTx, txRunner } from "@/lib/db/tx";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runInTx：D1 没有交互式事务时的降级", () => {
  it("本地能开事务时正常走事务", async () => {
    const work = vi.fn(async (tx: { user?: unknown }) => {
      expect(tx).toBeTruthy();
      return "ok";
    });
    await expect(runInTx(work)).resolves.toBe("ok");
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("遇到 D1 的「不支持交互式事务」时退化为直接执行，不再抛错", async () => {
    vi.spyOn(txRunner, "run").mockRejectedValue(
      new Error("Cloudflare D1 does not support interactive transactions.")
    );

    const work = vi.fn(async (tx: unknown) => {
      expect(tx).toBe(prisma);
      return "done";
    });
    await expect(runInTx(work)).resolves.toBe("done");
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("业务代码自己抛的错不会被吞掉，也不会被当成降级信号", async () => {
    const work = vi.fn(async () => {
      throw new Error("业务校验失败");
    });
    await expect(runInTx(work)).rejects.toThrow(/业务校验失败/);
  });
});
