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
  await prisma.travel.deleteMany();
  await prisma.travelGroup.deleteMany();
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

export async function seedTravel(overrides: Partial<typeof baseTravel> = {}) {
  return prisma.travel.create({ data: { ...baseTravel, ...overrides } });
}
