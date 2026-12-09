import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * 统一的环境变量读取。
 *
 * 本地开发走 process.env 就够了；Workers 上有两条路能拿到值：
 *   1. nodejs_compat 会把 Worker 的 vars / secrets 灌进 process.env（最常见）；
 *   2. Cloudflare 的 env 绑定（`getCloudflareContext().env`）。
 * 两条都试一遍，以免兼容标志版本差异导致「控制台明明配了，代码里读不到」。
 * 不在请求上下文时 getCloudflareContext 会抛，直接当作没有。
 */
export function readEnv(key: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env?.[key] : undefined;
  if (fromProcess) return fromProcess;
  try {
    const bindings = getCloudflareContext().env as unknown as Record<string, unknown>;
    const value = bindings?.[key];
    return typeof value === "string" && value ? value : undefined;
  } catch {
    return undefined;
  }
}
