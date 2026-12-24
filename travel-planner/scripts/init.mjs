// 首次初始化：建目录、生成 Prisma 客户端、建库、检查环境变量
// 用法：npm run setup

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const say = (s = "") => process.stdout.write(s + "\n");

function run(cmd) {
  execSync(cmd, { cwd: root, stdio: "inherit" });
}

say("");
say("TripLoom · 初始化");
say("=".repeat(40));

// 1. 环境变量文件
const envPath = path.join(root, ".env");
const examplePath = path.join(root, ".env.example");
if (!existsSync(envPath) && existsSync(examplePath)) {
  copyFileSync(examplePath, envPath);
  say("已从 .env.example 生成 .env，请填入 AI_API_KEY 后再启动。");
} else if (existsSync(envPath)) {
  say(".env 已存在，跳过。");
} else {
  say("警告：没有找到 .env，请手动创建（可参考 .env.example）。");
}

// 2. 数据目录
for (const dir of ["data", "data/uploads"]) {
  const p = path.join(root, dir);
  if (!existsSync(p)) {
    mkdirSync(p, { recursive: true });
    say(`已创建目录 ${dir}/`);
  }
}

// 3. Prisma
say("");
say("生成 Prisma 客户端…");
run("npx prisma generate");
say("");
say("同步数据库结构…");
run("npx prisma db push --skip-generate");

// 4. 提示
say("");
say("=".repeat(40));
say("初始化完成。");
say("");
say("下一步：");
say("  1. 打开 .env，填写 AI_API_KEY（DeepSeek / 通义 / 本地 Ollama 均可）");
say("  2. npm run dev");
say("  3. 浏览器打开 http://localhost:3000");
say("");
say("备份数据：直接拷贝 data/ 整个目录即可（含数据库与上传的图片）。");
say("");
