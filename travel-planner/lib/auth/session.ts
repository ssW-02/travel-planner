import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";

export const SESSION_COOKIE = "tp_session";
export const SESSION_DAYS = 30;

export type AuthUser = {
  id: string;
  username: string;
  displayName: string;
};

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 新建会话：返回明文 token（只给浏览器）与过期时间，库里只留哈希 */
export async function createSession(userId: string) {
  const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: { tokenHash: await sha256Hex(token), userId, expiresAt },
  });
  return { token, expiresAt };
}

/** 解析 token：过期或不存在都当未登录，顺手清掉过期记录 */
export async function resolveSession(token: string | null): Promise<AuthUser | null> {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: await sha256Hex(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return {
    id: session.user.id,
    username: session.user.username,
    displayName: session.user.displayName ?? session.user.username,
  };
}

export async function revokeSession(token: string | null): Promise<void> {
  if (!token) return;
  await prisma.session.deleteMany({ where: { tokenHash: await sha256Hex(token) } });
}

/** 从请求头里取 token：路由处理器统一走这里，不依赖 next/headers */
export function tokenFromRequest(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** 路由处理器入口：没登录直接抛 401，而不是返回空数据 */
export async function requireUser(req: Request): Promise<AuthUser> {
  const user = await resolveSession(tokenFromRequest(req));
  if (!user) throw Errors.unauthorized();
  return user;
}

export function sessionCookie(token: string, expiresAt: Date): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  return `${SESSION_COOKIE}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function expiredCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
