import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

function routeFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name === "route.ts") out.push(rel);
    }
  };
  walk("app/api");
  return out.sort();
}

/** 允许匿名访问的接口：只有注册、登录、登出、查当前用户 */
const PUBLIC_ROUTES = [
  "app/api/auth/register/route.ts",
  "app/api/auth/login/route.ts",
  "app/api/auth/logout/route.ts",
  "app/api/auth/me/route.ts",
];

/**
 * 护栏：新增接口必须走鉴权。
 *
 * 让一个接口忘记校验身份，代价是整库数据对外可见；
 * 所以这里用静态扫描把规则钉死，而不是靠人记住。
 */
describe("接口鉴权护栏", () => {
  it("除登录相关外，每个接口都通过 route(req, ...) 或 requireUser(req) 校验身份", () => {
    const offenders: string[] = [];
    for (const file of routeFiles()) {
      if (PUBLIC_ROUTES.includes(file)) continue;
      const src = fs.readFileSync(path.join(root, file), "utf8");
      const handlers = src.match(/export async function (?:GET|POST|PATCH|PUT|DELETE)\([^)]*\)/g) ?? [];
      if (handlers.length === 0) continue;
      for (const handler of handlers) {
        // 处理函数必须能拿到 Request
        if (!/req: Request/.test(handler)) {
          offenders.push(`${file} → ${handler} 缺少 req 参数`);
        }
      }
      const guarded = /route\(req,/.test(src) || /requireUser\(req\)/.test(src);
      if (!guarded) offenders.push(`${file} → 没有走 route(req, ...) / requireUser(req)`);
    }
    expect(offenders).toEqual([]);
  });

  it("公开接口白名单只包含登录相关路由", () => {
    for (const file of PUBLIC_ROUTES) {
      expect(file.startsWith("app/api/auth/"), file).toBe(true);
    }
  });

  it("租户过滤覆盖所有业务表，新增模型要显式登记", () => {
    const db = fs.readFileSync(path.join(root, "lib/db.ts"), "utf8");
    const schema = fs.readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
    const models = [...schema.matchAll(/^model (\w+)/gm)].map((m) => m[1]);
    // 账号、会话、登录失败记录不做租户过滤：前两者在归属判定之前就要读，
    // LoginAttempt 按 usernameKey 计数，此时还没有（也不需要）账号身份。
    // TravelShare 是跨账号的共享关系，服务层（lib/services/share.ts）用
    // rawPrisma + 显式权限校验，走租户过滤反而会把邀请功能卡死。
    // 其余业务表都必须出现在映射里。
    const exempt = new Set(["User", "Session", "LoginAttempt", "TravelShare"]);
    const missing = models.filter(
      (m) => !exempt.has(m) && !new RegExp(`["']?${m}["']?\\s*:`).test(db) && !db.includes(`"${m}"`)
    );
    expect(missing).toEqual([]);
  });
});
