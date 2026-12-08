/**
 * `@prisma/adapter-better-sqlite3` 在 Worker 构建中的替身。
 *
 * 生产构建时 next.config.mjs 把这个包名别名到这里，产物因此不包含
 * better-sqlite3——那个 adapter 在模块顶层就 `require("better-sqlite3")`，
 * 而它是原生 .node 模块，Workers 既没有、也打不进包，一旦进包就是
 * 「Worker 加载阶段失败、所有路由 500」。
 *
 * 正常路径下 Worker 一定拿得到 D1 binding，这个类不会被构造；
 * 真构造到了说明 binding 没配好，这里抛出可读的错误。
 */
export class PrismaBetterSqlite3 {
  constructor(_options?: unknown) {
    throw new Error(
      "未拿到 D1 绑定（env.DB）。Worker 运行时必须通过 wrangler.jsonc 的 d1_databases 配置数据库；" +
        "本地开发请用 npm run dev，本地预览请用 npm run preview。"
    );
  }
}
