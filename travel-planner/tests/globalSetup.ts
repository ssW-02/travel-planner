import { execSync } from "node:child_process";
import { existsSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";

export default function globalSetup() {
  const root = path.resolve(__dirname, "..");
  const dbPath = path.join(root, "data", "test.db");
  for (const f of [dbPath, `${dbPath}-journal`]) {
    if (existsSync(f)) rmSync(f);
  }
  mkdirSync(path.join(root, "data"), { recursive: true });
  mkdirSync(path.join(root, "data", "test-uploads"), { recursive: true });

  // 测试用 nodejs runtime 的客户端（cloudflare 版靠 workerd 的 ?module 语法加载 WASM，
  // Node 侧解析不了）。新克隆仓库第一次跑测试时它还不存在，这里顺手生成。
  execSync("node scripts/gen-test-schema.mjs", { cwd: root, stdio: "pipe" });
  execSync("npx prisma generate --schema prisma/schema.node.prisma", {
    cwd: root,
    stdio: "pipe",
  });

  // Prisma 7 移除了 --skip-generate（db push 也不再自动 generate）
  execSync("npx prisma db push", {
    cwd: root,
    env: { ...process.env, DATABASE_URL: "file:./data/test.db" },
    stdio: "pipe",
  });
}
