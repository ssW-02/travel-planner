import { prisma } from "@/lib/db";

/** 清空全部业务数据，保持 schema 不变。顺序遵守外键依赖。 */
export async function resetDb() {
  await prisma.aiTask.deleteMany();
  await prisma.planVersion.deleteMany();
  await prisma.activity.deleteMany();
  await prisma.resourceSource.deleteMany();
  await prisma.resource.deleteMany();
  await prisma.source.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.itinerary.deleteMany();
  await prisma.travelShare.deleteMany();
  await prisma.travel.deleteMany();
  await prisma.travelGroup.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
}

/** 建一个测试账号（直接落库，不走注册接口），返回明文密码便于登录测试 */
export async function createTestUser(
  overrides: { username?: string; password?: string; displayName?: string | null } = {}
) {
  const { hashPassword } = await import("@/lib/auth/password");
  const username = overrides.username ?? "tester";
  const password = overrides.password ?? "test-password-123";
  const user = await prisma.user.create({
    data: {
      username,
      usernameKey: username.normalize("NFKC").trim().toLowerCase(),
      displayName: overrides.displayName ?? null,
      passwordHash: await hashPassword(password),
    },
  });
  return { user, password };
}

/** 给测试里的 HTTP 请求用：直接开一个会话并返回 cookie 头 */
export async function cookieFor(userId: string): Promise<string> {
  const { createSession } = await import("@/lib/auth/session");
  const { token } = await createSession(userId);
  return `tp_session=${token}`;
}

export const baseTravel = {
  name: "日本关西 5 日游",
  destination: "日本·大阪/京都",
  startDate: "2026-04-01",
  endDate: "2026-04-05",
  travelerCount: 2,
  budget: 12000,
  budgetType: "total",
  preferences: JSON.stringify(["景点为主", "自然风光"]),
  travelPace: "normal",
  specialRequirements: "不吃生食",
};

/**
 * 播种旅行。owner 传 null 用于构造「迁移前的无主数据」；
 * 不传 owner 时保持旧签名（第一参即 overrides），老测试不用改。
 */
export async function seedTravel(overrides?: Partial<typeof baseTravel>): Promise<any>;
export async function seedTravel(
  owner: { id: string } | null,
  overrides?: Partial<typeof baseTravel>
): Promise<any>;
export async function seedTravel(
  ownerOrOverrides?: { id: string } | null | Partial<typeof baseTravel>,
  maybeOverrides?: Partial<typeof baseTravel>
) {
  const isOwner =
    ownerOrOverrides !== undefined &&
    ownerOrOverrides !== null &&
    typeof ownerOrOverrides === "object" &&
    "id" in ownerOrOverrides;
  const ownerId = isOwner ? (ownerOrOverrides as { id: string }).id : null;
  const overrides = (isOwner
    ? maybeOverrides
    : (ownerOrOverrides as Partial<typeof baseTravel> | undefined)) ?? {};
  return prisma.travel.create({ data: { ...baseTravel, ...overrides, ownerId } });
}
