import { describe, it, expect, beforeEach, vi } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import { createTextSource, createImageSource } from "@/lib/services/source";
import {
  extractSource,
  getExtraction,
  confirmExtraction,
  updateExtractedItem,
  deleteExtractedItem,
} from "@/lib/services/extract";
import { setDefaultClient, type AiClient, type ChatRequest } from "@/lib/ai/client";

class FakeClient implements AiClient {
  calls: ChatRequest[] = [];
  constructor(private responses: Array<string | Error>) {}

  async chat(req: ChatRequest): Promise<string> {
    this.calls.push(req);
    const next = this.responses.shift();
    if (next === undefined) throw new Error("no more fake responses");
    if (next instanceof Error) throw next;
    return next;
  }
}

const VALID = JSON.stringify({
  resources: [
    {
      name: "清水寺",
      category: "attraction",
      address: "京都府京都市东山区",
      description: "京都最古老的寺院，以清水舞台闻名。",
      recommendation_reason: "原文说第一次去京都必去",
      estimated_duration_min: 90,
      quote: "第一天可以去清水寺",
      confidence: 0.95,
    },
    {
      name: "鸭川",
      category: "other",
      description: "晚上散步的地方",
      quote: "晚上可以去鸭川附近吃饭",
    },
  ],
  warnings: ["原文未提供营业时间"],
});

async function makeTextSource(travelId: string) {
  return createTextSource(travelId, {
    text: "第一天可以去清水寺，附近有很多抹茶店，晚上可以去鸭川附近吃饭。",
    title: "京都攻略",
  });
}

beforeEach(async () => {
  await resetDb();
});

describe("M3 · 资料识别", () => {
  it("识别成功后进入待确认，字段映射正确", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    const client = new FakeClient([VALID]);

    const res = await extractSource(s.id, { client });

    expect(res.source.status).toBe("reviewing");
    expect(res.payload.resources).toHaveLength(2);
    expect(res.payload.resources[0].name).toBe("清水寺");
    expect(res.payload.resources[0].recommendationReason).toBe("原文说第一次去京都必去");
    expect(res.payload.resources[0].estimatedDuration).toBe(90);
    expect(res.payload.resources[1].address).toBeNull();
    expect(res.payload.warnings).toEqual(["原文未提供营业时间"]);

    const task = await prisma.aiTask.findUnique({ where: { id: res.taskId } });
    expect(task?.status).toBe("success");
    expect(task?.taskType).toBe("extract");
  });

  it("模型返回带代码块的 JSON 也能解析", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    const fenced = "```json\n" + VALID + "\n```";
    const res = await extractSource(s.id, { client: new FakeClient([fenced]) });
    expect(res.payload.resources).toHaveLength(2);
  });

  it("首次格式错误会在第二次尝试时回灌校验原因", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    const client = new FakeClient(['{"resources":[{"name":""}]}', VALID]);

    const res = await extractSource(s.id, { client });

    expect(res.payload.resources).toHaveLength(2);
    expect(client.calls).toHaveLength(2);
    expect(client.calls[1].retryHint).toBeTruthy();
  });

  it("两次都失败时记录失败原因，资料状态为识别失败", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    const client = new FakeClient(["这不是 JSON", "还是不是 JSON"]);

    await expect(extractSource(s.id, { client })).rejects.toThrow();

    const after = await prisma.source.findUnique({ where: { id: s.id } });
    expect(after?.status).toBe("failed");
    expect(after?.errorMessage).toBeTruthy();

    const task = await prisma.aiTask.findFirst({ where: { travelId: t.id } });
    expect(task?.status).toBe("failed");
  });

  it("网页读取失败的资料不允许识别", async () => {
    const t = await seedTravel();
    const s = await prisma.source.create({
      data: {
        travelId: t.id,
        sourceType: "url",
        title: "坏链接",
        originalUrl: "https://x.invalid",
        rawText: null,
        status: "failed",
      },
    });
    await expect(extractSource(s.id, { client: new FakeClient([VALID]) })).rejects.toThrow(
      /没有可识别的内容/
    );
    expect(await prisma.aiTask.count()).toBe(0);
  });

  it("已有任务在跑时拒绝重复提交", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    await prisma.aiTask.create({
      data: { travelId: t.id, taskType: "extract", status: "running", inputData: "{}" },
    });
    await expect(extractSource(s.id, { client: new FakeClient([VALID]) })).rejects.toThrow(
      /进行中/
    );
  });

  it("图片资料以 data URL 传给模型", async () => {
    const t = await seedTravel();
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const s = await createImageSource(t.id, {
      buffer: buf,
      mimeType: "image/png",
      filename: "shot.png",
    });
    const client = new FakeClient([VALID]);
    await extractSource(s.id, { client });

    expect(client.calls[0].images).toHaveLength(1);
    expect(client.calls[0].images?.[0].startsWith("data:image/png;base64,")).toBe(true);
  });

  it("图片识别切到 AI_VISION_MODEL，不占用文本模型", async () => {
    const t = await seedTravel();
    const s = await createImageSource(t.id, {
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      mimeType: "image/png",
      filename: "shot.png",
    });
    vi.stubEnv("AI_VISION_MODEL", "glm-4v-flash");
    const client = new FakeClient([VALID]);
    try {
      await extractSource(s.id, { client });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(client.calls[0].model).toBe("glm-4v-flash");
  });

  it("未配置视觉模型时不指定模型，交由客户端回落到 AI_MODEL", async () => {
    const t = await seedTravel();
    const s = await createImageSource(t.id, {
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      mimeType: "image/png",
      filename: "shot.png",
    });
    vi.stubEnv("AI_VISION_MODEL", "  ");
    const client = new FakeClient([VALID]);
    try {
      await extractSource(s.id, { client });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(client.calls[0].model).toBeUndefined();
  });

  it("文字资料不会被视觉模型影响", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    vi.stubEnv("AI_VISION_MODEL", "glm-4v-flash");
    const client = new FakeClient([VALID]);
    try {
      await extractSource(s.id, { client });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(client.calls[0].images).toBeUndefined();
    expect(client.calls[0].model).toBeUndefined();
  });

  it("模型把分类写成同义词时归一化，而不是让整批结果作废", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    // 视觉模型实测会输出 restaurant / sightseeing 这类词
    const synonym = JSON.stringify({
      resources: [
        { name: "菊乃井", category: "restaurant", quote: "怀石料理人均8000日元" },
        { name: "清水寺", category: "temple", quote: "第一天去清水寺" },
      ],
    });
    const client = new FakeClient([synonym]);
    await extractSource(s.id, { client });

    // 一次就通过，不应该靠重试纠正一个同义词
    expect(client.calls).toHaveLength(1);
    const ext = await getExtraction(s.id);
    expect(ext.payload.resources.map((r) => r.category)).toEqual(["food", "attraction"]);
  });

  it("模型异常同样落为失败状态", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    const client = new FakeClient([new Error("AI 请求超时")]);
    await expect(extractSource(s.id, { client })).rejects.toThrow();
    const after = await prisma.source.findUnique({ where: { id: s.id } });
    expect(after?.status).toBe("failed");
  });
});

describe("M3 · 待确认结果的编辑", () => {
  async function seedExtraction() {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    await extractSource(s.id, { client: new FakeClient([VALID]) });
    return { t, s };
  }

  it("可修改单条名称与类别", async () => {
    const { s } = await seedExtraction();
    const res = await updateExtractedItem(s.id, 0, { name: "清水寺（本堂）", category: "food" });
    expect(res.payload.resources[0].name).toBe("清水寺（本堂）");
    expect(res.payload.resources[0].category).toBe("food");
  });

  it("删除单条后仍保持待确认", async () => {
    const { s } = await seedExtraction();
    const res = await deleteExtractedItem(s.id, 0);
    expect(res.payload.resources).toHaveLength(1);
    expect(res.source.status).toBe("reviewing");
  });

  it("删除全部后资料自动标记完成", async () => {
    const { s } = await seedExtraction();
    await deleteExtractedItem(s.id, 0);
    const res = await deleteExtractedItem(s.id, 0);
    expect(res.payload.resources).toHaveLength(0);
    expect(res.source.status).toBe("done");
  });

  it("读取待确认结果", async () => {
    const { s } = await seedExtraction();
    const { payload } = await getExtraction(s.id);
    expect(payload.resources).toHaveLength(2);
  });
});

describe("M3 · 确认入库", () => {
  it("确认后资源进入资源库并与资料建立来源关联", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    await extractSource(s.id, { client: new FakeClient([VALID]) });
    const { payload } = await getExtraction(s.id);

    const res = await confirmExtraction(s.id, payload.resources);

    expect(res.created).toBe(2);
    expect(res.source.status).toBe("done");
    expect(res.remaining).toBe(0);

    const resources = await prisma.resource.findMany({ where: { travelId: t.id } });
    expect(resources).toHaveLength(2);
    expect(resources[0].userStatus).toBe("want");

    const links = await prisma.resourceSource.findMany();
    expect(links).toHaveLength(2);
    expect(links.every((l) => l.sourceId === s.id)).toBe(true);
    expect(links[0].quote).toBeTruthy();
  });

  it("再次导入同一篇攻略按增量处理：不新增资源，只补来源", async () => {
    const t = await seedTravel();
    const first = await makeTextSource(t.id);
    await extractSource(first.id, { client: new FakeClient([VALID]) });
    const p1 = await getExtraction(first.id);
    await confirmExtraction(first.id, p1.payload.resources);

    const second = await makeTextSource(t.id);
    await extractSource(second.id, { client: new FakeClient([VALID]) });
    const p2 = await getExtraction(second.id);
    const res = await confirmExtraction(second.id, p2.payload.resources);

    expect(res.created).toBe(0);
    expect(res.linked).toBe(2);
    expect(await prisma.resource.count({ where: { travelId: t.id } })).toBe(2);
    expect(await prisma.resourceSource.count()).toBe(4);
  });

  it("已有资源的用户编辑内容不会被新导入覆盖", async () => {
    const t = await seedTravel();
    const first = await makeTextSource(t.id);
    await extractSource(first.id, { client: new FakeClient([VALID]) });
    const p1 = await getExtraction(first.id);
    await confirmExtraction(first.id, p1.payload.resources);

    await prisma.resource.updateMany({
      where: { travelId: t.id, nameNormalized: "清水寺" },
      data: { description: "我自己写的备注", userStatus: "skipped" },
    });

    const second = await makeTextSource(t.id);
    await extractSource(second.id, { client: new FakeClient([VALID]) });
    const p2 = await getExtraction(second.id);
    await confirmExtraction(second.id, p2.payload.resources);

    const r = await prisma.resource.findFirst({ where: { travelId: t.id, nameNormalized: "清水寺" } });
    expect(r?.description).toBe("我自己写的备注");
    expect(r?.userStatus).toBe("skipped");
  });

  it("部分确认时剩余条目保留待确认", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    await extractSource(s.id, { client: new FakeClient([VALID]) });
    const { payload } = await getExtraction(s.id);

    const res = await confirmExtraction(s.id, [payload.resources[0]]);

    expect(res.created).toBe(1);
    expect(res.remaining).toBe(1);
    expect(res.source.status).toBe("reviewing");
  });

  it("空确认被拒绝", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);
    await extractSource(s.id, { client: new FakeClient([VALID]) });
    await expect(confirmExtraction(s.id, [])).rejects.toThrow(/至少选择一条/);
  });
});

describe("M3 · 失败态不会卡死", () => {
  it("未配置 AI 密钥时，资料不会被永久留在「识别中」", async () => {
    const t = await seedTravel();
    const s = await makeTextSource(t.id);

    vi.stubEnv("AI_API_KEY", "");
    setDefaultClient(null);
    try {
      await expect(extractSource(s.id)).rejects.toThrow(/密钥/);
    } finally {
      vi.unstubAllEnvs();
      setDefaultClient(null);
    }

    const after = await prisma.source.findUnique({ where: { id: s.id } });
    // 卡在 extracting 会让用户既看不到失败、也无法重试
    expect(after?.status).not.toBe("extracting");
    expect(after?.status).toBe("pending");

    // 修好配置后同一条资料能直接重试成功
    const retried = await extractSource(s.id, { client: new FakeClient([VALID]) });
    expect(retried.source.status).toBe("reviewing");
  });
});
