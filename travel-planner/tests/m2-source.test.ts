import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, seedTravel } from "./helpers";
import {
  createTextSource,
  createUrlSource,
  createImageSource,
  listSources,
  deleteSource,
} from "@/lib/services/source";
import { fetchArticle } from "@/lib/fetch-url";
import { readUpload, MAX_IMAGE_BYTES } from "@/lib/upload";

beforeEach(async () => {
  await resetDb();
});

const ARTICLE_HTML = `<!doctype html><html><head><title>京都四日行程分享</title></head>
<body><article><h1>京都四日行程分享</h1>
<p>第一天可以去清水寺，附近有很多抹茶店，晚上可以去鸭川附近吃饭。清水寺的舞台需要排队，建议早上八点前到达。</p>
<p>第二天推荐伏见稻荷大社，千本鸟居全程走完大约需要两个半小时，中途可以休息。下午可以去宇治抹茶老铺。</p>
<p>第三天安排岚山竹林和渡月桥，晚上回到京都市区逛街。</p>
</article></body></html>`;

function mockFetch(html: string, status = 200) {
  return (async () =>
    new Response(html, {
      status,
      headers: { "content-type": "text/html" },
    })) as unknown as typeof fetch;
}

function failingFetch(message = "network down") {
  return (async () => {
    throw new Error(message);
  }) as unknown as typeof fetch;
}

describe("M2 · 文字粘贴导入", () => {
  it("保存原文并按首行生成标题", async () => {
    const t = await seedTravel();
    const s = await createTextSource(t.id, {
      text: "第一天可以去清水寺，附近有很多抹茶店。\n第二天去伏见稻荷。",
    });
    expect(s.sourceType).toBe("text");
    expect(s.status).toBe("pending");
    expect(s.rawText).toContain("清水寺");
    expect(s.title).toContain("第一天可以去清水寺");
  });

  it("空文字被拒绝", async () => {
    const t = await seedTravel();
    await expect(createTextSource(t.id, { text: "   " })).rejects.toThrow(/请粘贴/);
  });

  it("超长文字被拒绝", async () => {
    const t = await seedTravel();
    await expect(createTextSource(t.id, { text: "啊".repeat(50001) })).rejects.toThrow(/超过/);
  });

  it("指定标题时优先使用标题", async () => {
    const t = await seedTravel();
    const s = await createTextSource(t.id, { text: "内容内容", title: "我的朋友推荐" });
    expect(s.title).toBe("我的朋友推荐");
  });
});

describe("M2 · URL 导入", () => {
  it("成功抓取正文与标题", async () => {
    const t = await seedTravel();
    const res = await createUrlSource(
      t.id,
      { url: "https://example.com/kyoto" },
      { fetchImpl: mockFetch(ARTICLE_HTML) }
    );
    expect(res.readable).toBe(true);
    expect(res.warning).toBeNull();
    expect(res.source.status).toBe("pending");
    expect(res.source.rawText).toContain("清水寺");
    expect(res.source.title).toBe("京都四日行程分享");
    expect(res.source.originalUrl).toBe("https://example.com/kyoto");
  });

  it("抓取失败时保留 URL 并标记失败，不伪装成已识别", async () => {
    const t = await seedTravel();
    const res = await createUrlSource(
      t.id,
      { url: "https://example.com/broken" },
      { fetchImpl: mockFetch("Not Found", 404) }
    );
    expect(res.readable).toBe(false);
    expect(res.warning).toMatch(/404/);
    expect(res.source.status).toBe("failed");
    expect(res.source.originalUrl).toBe("https://example.com/broken");
    expect(res.source.rawText).toBeNull();
    expect(res.source.errorMessage).toBeTruthy();

    const saved = await prisma.source.findUnique({ where: { id: res.source.id } });
    expect(saved?.status).toBe("failed");
  });

  it("网络异常同样落为失败记录", async () => {
    const t = await seedTravel();
    const res = await createUrlSource(
      t.id,
      { url: "https://example.com/x" },
      { fetchImpl: failingFetch() }
    );
    expect(res.readable).toBe(false);
    expect(res.source.status).toBe("failed");
  });

  it("格式错误的链接直接拒绝，不产生垃圾记录", async () => {
    const t = await seedTravel();
    await expect(createUrlSource(t.id, { url: "not-a-url" })).rejects.toThrow(/链接格式/);
    expect(await prisma.source.count()).toBe(0);
  });

  it("非 http 协议被拒绝", async () => {
    const t = await seedTravel();
    await expect(
      createUrlSource(t.id, { url: "ftp://example.com/a" })
    ).rejects.toThrow(/http/);
  });
});

describe("M2 · 图片上传", () => {
  it("合法图片落盘并记录相对路径", async () => {
    const t = await seedTravel();
    const buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const s = await createImageSource(t.id, {
      buffer,
      mimeType: "image/png",
      filename: "攻略截图.png",
    });
    expect(s.sourceType).toBe("image");
    expect(s.filePath).toBeTruthy();
    expect(s.filePath?.endsWith(".png")).toBe(true);
    // 文件确实写进了存储，且内容与上传的一致
    const stored = await readUpload(s.filePath!);
    expect(stored).not.toBeNull();
    expect(stored!.byteLength).toBe(buffer.byteLength);
    expect(s.status).toBe("pending");
  });

  it("不支持的格式被拒绝", async () => {
    const t = await seedTravel();
    await expect(
      createImageSource(t.id, {
        buffer: Buffer.from("gif"),
        mimeType: "image/gif",
        filename: "a.gif",
      })
    ).rejects.toThrow(/JPG/);
  });

  it("超过 10MB 被拒绝", async () => {
    const t = await seedTravel();
    await expect(
      createImageSource(t.id, {
        buffer: Buffer.alloc(MAX_IMAGE_BYTES + 1),
        mimeType: "image/jpeg",
        filename: "big.jpg",
      })
    ).rejects.toThrow(/10MB/);
  });

  it("空文件被拒绝", async () => {
    const t = await seedTravel();
    await expect(
      createImageSource(t.id, { buffer: Buffer.alloc(0), mimeType: "image/png" })
    ).rejects.toThrow(/为空/);
  });
});

describe("M2 · 资料列表与删除", () => {
  it("列表包含识别结果数与状态，按时间倒序", async () => {
    const t = await seedTravel();
    await createTextSource(t.id, { text: "第一篇攻略内容", title: "第一篇" });
    await createTextSource(t.id, { text: "第二篇攻略内容", title: "第二篇" });
    const list = await listSources(t.id);
    expect(list).toHaveLength(2);
    expect(list[0].title).toBe("第二篇");
    expect(list[0].status).toBe("pending");
    expect(list[0].resourceCount).toBe(0);
  });

  it("删除资料会移除来源关联，但资源本身保留", async () => {
    const t = await seedTravel();
    const s = await createTextSource(t.id, { text: "清水寺很好看", title: "攻略" });
    const r = await prisma.resource.create({
      data: {
        travelId: t.id,
        name: "清水寺",
        nameNormalized: "清水寺",
        category: "attraction",
      },
    });
    await prisma.resourceSource.create({ data: { resourceId: r.id, sourceId: s.id } });

    await deleteSource(s.id);

    expect(await prisma.resourceSource.count()).toBe(0);
    expect(await prisma.resource.count()).toBe(1);
  });
});

describe("M2 · 网页正文提取", () => {
  it("正文过短的页面判定为抓取失败", async () => {
    const res = await fetchArticle("https://example.com", {
      fetchImpl: mockFetch("<html><body><div>短</div></body></html>"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/正文/);
  });

  it("超时给出可读提示", async () => {
    const hanging = (async (_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    }) as unknown as typeof fetch;

    const res = await fetchArticle("https://example.com/slow", {
      fetchImpl: hanging,
      timeoutMs: 30,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/超时/);
  });
});
