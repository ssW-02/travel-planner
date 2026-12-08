import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@prisma/client", "prisma", "better-sqlite3"],
  eslint: { ignoreDuringBuilds: true },
  webpack: (config) => {
    // 构建与线上用 cloudflare runtime 的客户端（WASM 交给 workerd），测试走 nodejs 版
    config.resolve.alias["@/prisma-client$"] = path.resolve(
      projectRoot,
      "lib/generated/prisma/client"
    );
    // Prisma 7 的 query compiler 是 WASM，webpack 5 默认不处理
    config.experiments = { ...config.experiments, asyncWebAssembly: true };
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
