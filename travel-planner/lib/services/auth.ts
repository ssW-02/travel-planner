import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, Errors } from "@/lib/errors";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, type AuthUser } from "@/lib/auth/session";

/** 用户名：中文、字母、数字、下划线、连字符，2–20 位 */
const usernameSchema = z
  .string({ required_error: "请填写用户名" })
  .trim()
  .min(2, "用户名至少 2 个字符")
  .max(20, "用户名最多 20 个字符")
  .regex(/^[\p{L}\p{N}_-]+$/u, "用户名只能包含中文、字母、数字、下划线和连字符");

const passwordSchema = z
  .string({ required_error: "请填写密码" })
  .min(8, "密码至少 8 位")
  .max(64, "密码最多 64 位");

const credentialsSchema = z.object({ username: usernameSchema, password: passwordSchema });

export type Credentials = z.infer<typeof credentialsSchema>;

export function serializeUser(user: {
  id: string;
  username: string;
  displayName: string | null;
}): AuthUser {
  return { id: user.id, username: user.username, displayName: user.displayName ?? user.username };
}

/**
 * 登录失败限流：同一用户名 10 分钟内错 5 次就先挡住。
 *
 * 必须落库：Workers 每个请求可能落在不同 isolate，进程内的 Map 既不共享、
 * 也会随 isolate 回收清零，等于给暴力破解开了后门。
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 5;

async function recentFailures(key: string): Promise<number> {
  const cutoff = new Date(Date.now() - WINDOW_MS);
  return prisma.loginAttempt.count({
    where: { usernameKey: key, createdAt: { gt: cutoff } },
  });
}

async function noteFailure(key: string): Promise<void> {
  await prisma.loginAttempt.create({ data: { usernameKey: key } });
  // 顺手清掉窗口外的旧记录，避免这张表无限增长
  await prisma.loginAttempt.deleteMany({
    where: { usernameKey: key, createdAt: { lte: new Date(Date.now() - WINDOW_MS) } },
  });
}

export async function resetLoginFailures(key: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({ where: { usernameKey: key } });
}

function usernameKey(raw: string): string {
  return raw.normalize("NFKC").trim().toLowerCase();
}

/**
 * 注册。开放注册，每个账号一套独立数据。
 * 首个账号会认领迁移前遗留的无主数据（ownerId 为 null 的旅行/分组）。
 */
export async function registerUser(raw: unknown) {
  const { username, password } = credentialsSchema.parse(raw);
  const key = usernameKey(username);

  const exists = await prisma.user.findUnique({ where: { usernameKey: key } });
  if (exists) throw Errors.conflict("这个用户名已被占用，换一个试试");

  const user = await prisma.user.create({
    data: { username, usernameKey: key, passwordHash: await hashPassword(password) },
  });

  // 只有第一个账号能认领存量数据，之后注册的账号都从空白开始
  let claimedTravels = 0;
  const userCount = await prisma.user.count();
  if (userCount === 1) {
    const [travels, groups] = await prisma.$transaction([
      prisma.travel.updateMany({ where: { ownerId: null }, data: { ownerId: user.id } }),
      prisma.travelGroup.updateMany({ where: { ownerId: null }, data: { ownerId: user.id } }),
    ]);
    claimedTravels = travels.count + groups.count;
  }

  const session = await createSession(user.id);
  return { user: serializeUser(user), ...session, claimed: claimedTravels };
}

export async function loginUser(raw: unknown) {
  const parsed = credentialsSchema.safeParse(raw);
  // 登录失败不暴露「哪个字段不对」，统一一句
  if (!parsed.success) throw Errors.unauthorized("用户名或密码不正确");
  const { username, password } = parsed.data;
  const key = usernameKey(username);

  if ((await recentFailures(key)) >= MAX_FAILURES) {
    throw new AppError("RATE_LIMITED", "尝试次数过多，请 10 分钟后再试", 429);
  }

  const user = await prisma.user.findUnique({ where: { usernameKey: key } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    await noteFailure(key);
    throw Errors.unauthorized("用户名或密码不正确");
  }

  await resetLoginFailures(key);
  const session = await createSession(user.id);
  return { user: serializeUser(user), ...session };
}
