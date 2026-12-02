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

  execSync("npx prisma db push --skip-generate", {
    cwd: root,
    env: { ...process.env, DATABASE_URL: "file:../data/test.db" },
    stdio: "pipe",
  });
}
