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

  // 路径语义与 Prisma CLI 一致：相对 prisma/schema.prisma 所在目录
  execSync("npx prisma db push", {
    cwd: root,
    env: { ...process.env, DATABASE_URL: "file:../data/test.db" },
    stdio: "pipe",
  });
}
