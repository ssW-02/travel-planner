import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma 7 的 CLI 配置入口。
 *
 * v7 起 .env 不再自动加载，datasource.url 也从 schema 挪到了这里。
 * 注意：这张表最终跑在 Cloudflare D1 上，schema 变更走
 * `prisma migrate diff` 生成 SQL + `wrangler d1 migrations apply`，
 * 不使用 prisma migrate dev（它需要直连数据库的 Node 环境）。
 * 这里的 DATABASE_URL 只服务于本地生成 SQL 和 Node 侧脚本。
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // 线上构建环境没有 .env，这里给默认值，保证 `prisma generate` 能在 CI 里跑通。
    // 真正连哪个库由 lib/db.ts 的 adapter 决定，这个 url 只用于 CLI。
    url: process.env.DATABASE_URL ?? "file:./data/app.db",
  },
});
