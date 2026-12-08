import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@prisma/client", "prisma", "better-sqlite3"],
  eslint: { ignoreDuringBuilds: true },
  webpack: (config) => {
    // 生产构建（含 opennextjs-cloudflare build / preview）里不能出现 better-sqlite3：
    // 它是原生 .node 模块，Worker 既没有也打不进去，而 adapter 在模块顶层就 require 它，
    // 一旦进包就是「加载即失败、所有路由 500」。按包名替换成同签名的空壳，
    // 只在真缺 D1 binding 时抛错。注意键要用包名而不是 @/ 前缀——
    // @/ 开头的路径会被 Next 的 tsconfig paths 先解析成绝对路径，别名匹配不上。
    if (process.env.NODE_ENV === "production") {
      config.resolve.alias["@prisma/adapter-better-sqlite3$"] = path.resolve(
        projectRoot,
        "lib/db/sqlite-adapter.stub.ts"
      );
    }
    return config;
  },
};

export default nextConfig;

// 只有显式要求时才启动本地 Cloudflare binding 桥接（会拉起 workerd，Windows 上不稳）。
// 默认不启动：本地开发与测试直接走 Node（SQLite + 磁盘），行为与生产一致但更轻。
// 需要验证 D1/R2 真实行为时：USE_CLOUDFLARE_BINDINGS=1 npm run dev
if (process.env.USE_CLOUDFLARE_BINDINGS === "1") {
  const { initOpenNextCloudflareForDev } = await import("@opennextjs/cloudflare");
  initOpenNextCloudflareForDev();
}
