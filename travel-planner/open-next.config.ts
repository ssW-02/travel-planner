import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * OpenNext 的 Cloudflare 适配配置。
 *
 * 本项目全部路由都是 force-dynamic（每次都查库、都看登录态），没有 ISR / 预渲染，
 * 所以不启用增量缓存 —— 启用反而会引入 KV/R2 的一致性延迟，对这里是负收益。
 *
 * middleware.external 必须显式写：Cloudflare 适配器内部会把 middleware 设成 external，
 * 但 compileOpenNextConfig 判断「是否要编译 edge 版配置」发生在这次修改之前，
 * 不声明就会出现「找不到 open-next.config.edge.mjs」的构建失败。
 * defineCloudflareConfig 的类型只收缓存相关字段，所以在这里补到 default 上。
 */
const base = defineCloudflareConfig();

export default {
  ...base,
  default: {
    ...base.default,
    middleware: {
      external: true,
    },
  },
};
