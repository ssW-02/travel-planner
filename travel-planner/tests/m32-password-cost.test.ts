import { afterEach, describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/lib/auth/password";

const ORIGINAL = process.env.PBKDF2_ITERATIONS;

/** 从 pbkdf2$<iter>$<salt>$<digest> 里取迭代次数 */
function iterationsOf(stored: string): number {
  return Number(stored.split("$")[1]);
}

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.PBKDF2_ITERATIONS;
  else process.env.PBKDF2_ITERATIONS = ORIGINAL;
});

describe("密码哈希在 Workers 免费额度内可跑", () => {
  it("默认迭代次数不超过 workerd 上限 100000", async () => {
    delete process.env.PBKDF2_ITERATIONS;
    const stored = await hashPassword("probe12345");
    const iterations = iterationsOf(stored);
    expect(Number.isInteger(iterations)).toBe(true);
    expect(iterations).toBeLessThanOrEqual(100_000);
    expect(iterations).toBeGreaterThanOrEqual(1_000);
    expect(await verifyPassword("probe12345", stored)).toBe(true);
    expect(await verifyPassword("wrong-pass", stored)).toBe(false);
  });

  it("可用 PBKDF2_ITERATIONS 调整，且超限会被夹到 100000", async () => {
    process.env.PBKDF2_ITERATIONS = "50000";
    expect(iterationsOf(await hashPassword("abc12345"))).toBe(50_000);

    process.env.PBKDF2_ITERATIONS = "999999";
    expect(iterationsOf(await hashPassword("abc12345"))).toBe(100_000);

    process.env.PBKDF2_ITERATIONS = "10";
    expect(iterationsOf(await hashPassword("abc12345"))).toBe(25_000);

    process.env.PBKDF2_ITERATIONS = "不是数字";
    expect(iterationsOf(await hashPassword("abc12345"))).toBe(25_000);
  });

  it("跨迭代次数的老哈希仍能校验（迭代次数存在串里）", async () => {
    process.env.PBKDF2_ITERATIONS = "10000";
    const stored = await hashPassword("legacy-pass");
    expect(iterationsOf(stored)).toBe(10_000);
    delete process.env.PBKDF2_ITERATIONS;
    expect(await verifyPassword("legacy-pass", stored)).toBe(true);
  });
});
