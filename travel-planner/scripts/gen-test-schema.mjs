import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * 从 prisma/schema.prisma 派生一份仅供 Node（vitest / 本地脚本）使用的 schema。
 *
 * 生产用的客户端带 runtime = "cloudflare"，WASM 走 workerd 的 `?module` 导入，
 * Node 解析不了；测试需要 nodejs runtime 的那份。两份内容除 generator 外完全一致，
 * 用脚本派生可以保证加字段时不会漏同步。
 *
 * 用法：node scripts/gen-test-schema.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const srcPath = path.join(root, "prisma", "schema.prisma");
const outPath = path.join(root, "prisma", "schema.node.prisma");

const src = readFileSync(srcPath, "utf8");
const generator = `generator client {
  provider = "prisma-client"
  output   = "../lib/generated/prisma-node"
  runtime  = "nodejs"
}`;

const replaced = src.replace(/generator client \{[\s\S]*?\n\}/, generator);
if (replaced === src) {
  console.error("未找到 generator client 块，schema 结构可能已变");
  process.exit(1);
}

writeFileSync(
  outPath,
  `// 由 scripts/gen-test-schema.mjs 自动生成，请勿手改。改 prisma/schema.prisma 后重新生成。\n${replaced}`,
  "utf8"
);
console.log("已生成", path.relative(root, outPath));
