import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { prisma } from "@/lib/db";
import { baseTravel, cookieFor, createTestUser, resetDb } from "./helpers";
import { createTravel, getTravel, updateTravel } from "@/lib/services/travel";
import { getHomeGroups } from "@/lib/services/group";
import { readCover, saveCoverUpload } from "@/lib/services/cover";
import * as coversRoute from "@/app/api/covers/route";
import * as coverFileRoute from "@/app/api/covers/[name]/route";
import {
  COVER_GROUPS,
  COVER_LIBRARY,
  coverFor,
  isAllowedCoverUrl,
  resolveCover,
} from "@/lib/cover";

const root = path.resolve(__dirname, "..");
const CITY = "/covers/library/city-street.jpg";
/** 1x1 透明 PNG */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

function baseInput() {
  return {
    name: "日本关西 5 日游",
    destination: "日本·大阪/京都",
    startDate: "2026-04-01",
    endDate: "2026-04-05",
    travelerCount: 2,
  };
}

function ctx(name: string) {
  return { params: Promise.resolve({ name }) };
}

async function readJson(res: Response) {
  return { status: res.status, body: (await res.json()) as any };
}

/** 封面上传接口现在要求登录，测试统一带上会话 Cookie */
let sessionCookie = "";

beforeEach(async () => {
  await resetDb();
  const { user } = await createTestUser();
  sessionCookie = await cookieFor(user.id);
});

describe("问题三 · 旅行自选封面（数据层）", () => {
  it("可以把封面设为图库里的图，首页列表会带回这个地址", async () => {
    const t = await createTravel(baseInput());
    const res = await updateTravel(t.id, { coverUrl: CITY });
    expect(res.travel.coverUrl).toBe(CITY);
    // 换封面不算会影响行程的改动
    expect(res.impact.shouldWarn).toBe(false);

    const home = await getHomeGroups();
    expect(home.travels[0].coverUrl).toBe(CITY);
  });

  it("自选封面优先于目的地匹配；清空后恢复为自动匹配", async () => {
    const t = await prisma.travel.create({ data: { ...baseTravel, coverUrl: CITY } });
    expect(resolveCover(await getTravel(t.id))).toBe(CITY);

    await updateTravel(t.id, { coverUrl: null });
    const after = await getTravel(t.id);
    expect(after.coverUrl).toBeNull();
    expect(resolveCover(after)).toBe(coverFor(after.destination));
  });

  it("封面地址只接受本地图库或上传接口的地址，外链和路径穿越被拒绝", async () => {
    const t = await createTravel(baseInput());
    for (const bad of [
      "https://example.com/a.jpg",
      "javascript:alert(1)",
      "/covers/../data/app.db",
      "/covers/library/../../x.jpg",
      "/api/covers/../../secret.png",
      "/uploads/x.jpg",
    ]) {
      await expect(updateTravel(t.id, { coverUrl: bad }), bad).rejects.toThrow(/封面/);
    }
    expect((await getTravel(t.id)).coverUrl).toBeNull();
  });

  it("非法的旧值不会让页面破图：resolveCover 会退回目的地匹配", () => {
    expect(resolveCover({ coverUrl: "https://evil/x.jpg", destination: "北京" })).toBe(
      "/covers/beijing.jpg"
    );
    expect(resolveCover({ coverUrl: undefined, destination: "曼谷" })).toBe("/covers/generic.jpg");
  });
});

describe("问题三 · 本地图库", () => {
  it("图库覆盖城市、乡村、自然、目的地四类，且地址都合法、文件真实存在", () => {
    expect(COVER_GROUPS.map((g) => g.key)).toEqual(["city", "countryside", "nature", "destination"]);
    expect(new Set(COVER_LIBRARY.map((c) => c.id)).size).toBe(COVER_LIBRARY.length);
    for (const g of COVER_GROUPS) {
      expect(COVER_LIBRARY.filter((c) => c.group === g.key).length, g.key).toBeGreaterThanOrEqual(
        2
      );
    }
    for (const c of COVER_LIBRARY) {
      expect(isAllowedCoverUrl(c.src), c.src).toBe(true);
      const p = path.join(root, "public", c.src.replace(/^\//, ""));
      expect(fs.existsSync(p), `缺少 ${c.src}`).toBe(true);
      expect(fs.statSync(p).size, `${c.src} 不应为空文件`).toBeGreaterThan(1000);
    }
  });
});

describe("问题三 · 上传封面接口", () => {
  it("上传 PNG 后返回 /api/covers/ 地址，并且可以直接读回同一份文件", async () => {
    const form = new FormData();
    form.append("file", new File([PNG], "cover.png", { type: "image/png" }));
    const res = await coversRoute.POST(
      new Request("http://127.0.0.1/api/covers", {
        method: "POST",
        body: form,
        headers: { cookie: sessionCookie },
      })
    );
    const { status, body } = await readJson(res);
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.url).toMatch(/^\/api\/covers\/[A-Za-z0-9_-]+\.png$/);

    const name = body.data.url.replace("/api/covers/", "");
    const file = await readCover(name);
    expect(Buffer.compare(file.buffer, PNG)).toBe(0);
    expect(file.mimeType).toBe("image/png");

    const get = await coverFileRoute.GET(
      new Request("http://127.0.0.1/x", { headers: { cookie: sessionCookie } }),
      ctx(name)
    );
    expect(get.status).toBe(200);
    expect(get.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await get.arrayBuffer()).equals(PNG)).toBe(true);
  });

  it("上传的地址可以保存到旅行上，完成「上传 → 设为封面」整条链路", async () => {
    const saved = await saveCoverUpload({ buffer: PNG, mimeType: "image/png" });
    const t = await createTravel(baseInput());
    const res = await updateTravel(t.id, { coverUrl: saved.url });
    expect(resolveCover(res.travel)).toBe(saved.url);
  });

  it("格式不符、空文件、超限、缺文件都返回 400 和中文提示，不会 500", async () => {
    const post = async (file: File | null) => {
      const form = new FormData();
      if (file) form.append("file", file);
      return readJson(await coversRoute.POST(
        new Request("http://127.0.0.1/api/covers", {
          method: "POST",
          body: form,
          headers: { cookie: sessionCookie },
        })
      ));
    };
    const gif = await post(new File([PNG], "a.gif", { type: "image/gif" }));
    expect(gif.status).toBe(400);
    expect(gif.body.error.message).toMatch(/JPG、PNG、WebP/);

    const empty = await post(new File([], "a.png", { type: "image/png" }));
    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toMatch(/为空/);

    const big = await post(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "a.png", { type: "image/png" }));
    expect(big.status).toBe(400);
    expect(big.body.error.message).toMatch(/10MB/);

    const missing = await post(null);
    expect(missing.status).toBe(400);
    expect(missing.body.error.message).toMatch(/未收到/);
  });

  it("读取接口拒绝路径穿越和不存在的文件", async () => {
    for (const name of ["../../app.db", "..%2F..%2Fapp.db", "a.txt", "no-such-file.png"]) {
      const res = await coverFileRoute.GET(
        new Request("http://127.0.0.1/x", { headers: { cookie: sessionCookie } }),
        ctx(name)
      );
      expect(res.status, name).toBe(404);
    }
  });
});

