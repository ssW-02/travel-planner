import { beforeEach, describe, expect, it } from "vitest";

import * as meRoute from "@/app/api/auth/me/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as registerRoute from "@/app/api/auth/register/route";
import * as logoutRoute from "@/app/api/auth/logout/route";

import { createTestUser, resetDb, seedTravel } from "./helpers";
import { createSession, resolveSession, revokeSession } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { loginUser, registerUser, resetLoginFailures } from "@/lib/services/auth";
import { prisma } from "@/lib/db";

function post(url: string, body?: unknown, cookie?: string) {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function get(url: string, cookie?: string) {
  return new Request(url, { headers: cookie ? { cookie } : {} });
}

async function body(res: Response) {
  return (await res.json()) as {
    ok: boolean;
    data?: any;
    error?: { code: string; message: string };
  };
}

/** 从 Set-Cookie 里取出会话 token */
function tokenOf(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return decodeURIComponent(raw.split(";")[0].split("=")[1] ?? "");
}

beforeEach(async () => {
  await resetDb();
  await resetLoginFailures("tester");
});

describe("密码哈希", () => {
  it("同一个密码每次加盐不同，但都能校验通过", async () => {
    const a = await hashPassword("correct-horse-1");
    const b = await hashPassword("correct-horse-1");
    expect(a).not.toBe(b);
    expect(a.startsWith("pbkdf2$")).toBe(true);
    expect(await verifyPassword("correct-horse-1", a)).toBe(true);
    expect(await verifyPassword("correct-horse-1", b)).toBe(true);
    expect(await verifyPassword("wrong-password", a)).toBe(false);
  });

  it("被篡改或格式错误的哈希一律判为失败，而不是抛异常", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "plain-text")).toBe(false);
    expect(await verifyPassword("x", "pbkdf2$0$aa$bb")).toBe(false);
    const good = await hashPassword("secret-1234");
    const broken = good.slice(0, -4) + "AAAA";
    expect(await verifyPassword("secret-1234", broken)).toBe(false);
  });
});

describe("注册", () => {
  it("注册成功后能拿到会话，用户名大小写不敏感地占位", async () => {
    const out = await registerUser({ username: "Alice", password: "password-123" });
    expect(out.user.username).toBe("Alice");
    expect(out.token.length).toBeGreaterThan(20);

    const session = await resolveSession(out.token);
    expect(session?.id).toBe(out.user.id);

    await expect(registerUser({ username: "alice", password: "password-456" })).rejects.toThrow(
      /已被占用/
    );
  });

  it("用户名和密码不合规时给出中文提示", async () => {
    await expect(registerUser({ username: "a", password: "password-123" })).rejects.toThrow(
      /至少 2 个字符/
    );
    await expect(registerUser({ username: "a b", password: "password-123" })).rejects.toThrow(
      /只能包含/
    );
    await expect(registerUser({ username: "alice", password: "short" })).rejects.toThrow(
      /至少 8 位/
    );
  });

  it("首个注册账号认领迁移前遗留的无主旅行与分组", async () => {
    const orphan = await seedTravel(null);
    const group = await prisma.travelGroup.create({ data: { name: "旧分组", icon: "folder" } });

    const first = await registerUser({ username: "owner", password: "password-123" });
    expect(first.claimed).toBe(2);
    expect((await prisma.travel.findUnique({ where: { id: orphan.id } }))?.ownerId).toBe(
      first.user.id
    );
    expect((await prisma.travelGroup.findUnique({ where: { id: group.id } }))?.ownerId).toBe(
      first.user.id
    );

    // 第二个账号不能再抢别人（包括无主）的数据
    const second = await registerUser({ username: "guest", password: "password-456" });
    expect(second.claimed).toBe(0);
    expect((await prisma.travel.findUnique({ where: { id: orphan.id } }))?.ownerId).toBe(
      first.user.id
    );
  });
});

describe("登录与会话", () => {
  it("密码正确才发会话，错误密码返回 401 且不泄露哪个错", async () => {
    await createTestUser({ username: "bob", password: "password-123" });

    const ok = await loginUser({ username: "bob", password: "password-123" });
    expect(await resolveSession(ok.token)).toMatchObject({ username: "bob" });

    await expect(loginUser({ username: "bob", password: "wrong-pass" })).rejects.toThrow(
      /用户名或密码不正确/
    );
    await expect(loginUser({ username: "nobody", password: "password-123" })).rejects.toThrow(
      /用户名或密码不正确/
    );
  });

  it("连续输错 5 次先限流，而不是无限试", async () => {
    await createTestUser({ username: "carol", password: "password-123" });
    await resetLoginFailures("carol");
    for (let i = 0; i < 5; i += 1) {
      await expect(loginUser({ username: "carol", password: "bad-pass" })).rejects.toThrow(
        /不正确/
      );
    }
    await expect(loginUser({ username: "carol", password: "password-123" })).rejects.toThrow(
      /次数过多/
    );
  });

  it("会话过期后解析为空，登出后旧 token 立即失效", async () => {
    const { user } = await createTestUser();
    const { token } = await createSession(user.id);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await resolveSession(token)).toBeNull();

    const fresh = await createSession(user.id);
    expect(await resolveSession(fresh.token)).not.toBeNull();
    await revokeSession(fresh.token);
    expect(await resolveSession(fresh.token)).toBeNull();
  });
});

describe("鉴权接口", () => {
  it("没登录访问 /api/auth/me 得到 401，登录后拿到当前用户", async () => {
    const anonymous = await meRoute.GET(get("http://localhost/api/auth/me"));
    expect(anonymous.status).toBe(401);
    expect((await meRoute.GET(get("http://localhost/api/auth/me"))).status).toBe(401);

    const reg = await registerRoute.POST(
      post("http://localhost/api/auth/register", { username: "dave", password: "password-123" })
    );
    expect(reg.status).toBe(201);
    const cookie = `tp_session=${tokenOf(reg)}`;

    const me = await meRoute.GET(get("http://localhost/api/auth/me", cookie));
    expect(me.status).toBe(200);
    expect((await body(me)).data).toMatchObject({ username: "dave" });
  });

  it("注册接口带上 HttpOnly 会话 Cookie；登出后同一个 Cookie 失效", async () => {
    const reg = await registerRoute.POST(
      post("http://localhost/api/auth/register", { username: "erin", password: "password-123" })
    );
    const setCookie = reg.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Max-Age=\d+/);

    const cookie = `tp_session=${tokenOf(reg)}`;
    const out = await logoutRoute.POST(post("http://localhost/api/auth/logout", undefined, cookie));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect((await meRoute.GET(get("http://localhost/api/auth/me", cookie))).status).toBe(401);
  });

  it("登录接口错误密码返回 401 中文提示", async () => {
    await createTestUser({ username: "frank", password: "password-123" });
    const res = await loginRoute.POST(
      post("http://localhost/api/auth/login", { username: "frank", password: "nope-nope" })
    );
    expect(res.status).toBe(401);
    const payload = await body(res);
    expect(payload.ok).toBe(false);
    expect(payload.error?.message).toMatch(/用户名或密码不正确/);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
