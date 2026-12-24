# AI 交接文档（AI-HANDOFF）

> **给接手这个项目的 AI 的元指令**
>
> 这个项目已经跑在 Cloudflare Workers 上，不是全新的代码库。
> 第 3 节「硬约束」是多次线上故障换来的结论，**不要"优化"掉它们**，
> 也不要在不读第 9 节的情况下替换任何依赖的版本。
> 改动前先读第 6、7 节的标准流程，尤其第 7 节（数据库迁移）。

---

## 1. 项目是什么

**TripLoom**：把零散旅行攻略（截图 / 文字 / 网页链接）整理成资源库，
再由 AI 生成可修改的每日行程。

核心产品约束：**AI 永远不能直接写入正式行程**。它在暂存区产出方案（proposal），
用户看到差异、逐条勾选后，才应用到正式行程。这条设计不能破。

技术形态：Next.js 15 App Router + Prisma + Cloudflare D1/KV，通过
`@opennextjs/cloudflare` 部署到 Cloudflare Workers（**不是 Pages**）。

---

## 2. 当前状态

| 项 | 值 |
|---|---|
| 线上地址 | `https://travel-planner.1953578081.workers.dev` |
| 部署平台 | Cloudflare Workers + OpenNext（GitHub 集成，push 自动构建） |
| 数据库 | Cloudflare D1，binding `DB`，database_id `649abff3-760a-4d29-8f01-3d35110eacd9` |
| 文件存储 | Cloudflare KV，binding `FILES`，id `714f45d671b54c4293c005d309b4c753` |
| AI 服务 | 智谱（`https://open.bigmodel.cn/api/paas/v4`），模型 `glm-4-flash` / 视觉 `glm-4v-flash` |
| 测试 | 505 项，52 个测试文件（`npm test`） |
| 本地数据库 | SQLite（`data/app.db`），走 `better-sqlite3` 适配器 |

线上已实测通过：注册、登录、会话、限流、创建行程、AI 提取（文本+图片）、
确认入库、生成方案、应用方案、移动活动、封面上传/读取。

---

## 3. 硬约束（改动前必读，逐条都有线上血案）

### 3.1 四个 Prisma 包必须锁在 6.19.0，绝不能升到 7

```json
"@prisma/client": "6.19.0",
"@prisma/adapter-d1": "6.19.0",
"@prisma/adapter-better-sqlite3": "6.19.0",
"prisma": "6.19.0"
```

Prisma 7 的 rust-free client 用 workerd 专有的 `import("...wasm?module")`，
Next 的 webpack 不认，线上每次查库都 500：
`readAll '/bundle/static/wasm/query_engine_bg.wasm' failed`。

6.19 把 SQLite 引擎 base64 内联进 JS，wrangler 能正常打包（实测 887 KiB gzip，
免费版上限 3 MiB）。**升级 = 全站查库挂掉。**

### 3.2 不要用 `prisma.$transaction(async tx => ...)`

`@prisma/adapter-d1` 遇到交互式事务**直接抛错**（不是静默降级）：
`Cloudflare D1 does not support interactive transactions`。

所有多步写入必须走 `lib/db/tx.ts` 的 `runInTx()`：本地开真事务，D1 上退化为逐条执行。
目前 `extract` / `group` / `itinerary` / `resource` / `version` / `plan.applyTx` 都已改造。
**新增事务一律用 `runInTx`。**

### 3.3 不要加回 `openai` SDK

SDK 4.77 在 workerd 里崩在内部 headers 处理上
（`TypeError: Cannot read properties of null (reading 'has')`），
把真实原因包装成一句无用的 `Connection error.`。

`lib/ai/client.ts` 现在直接用 `fetch` 打 `${AI_BASE_URL}/chat/completions`，
只用到 chat completions 一个接口，自己发请求更可控。
`package.json` 里 `openai` 只是残留依赖，**没有代码 import 它**。

### 3.4 环境变量必须经 `readEnv()` 读，不要直接 `process.env.XXX`

Workers 上 `process.env` 依赖 `nodejs_compat` 注入，版本差异下可能取不到 Secret。
`lib/env.ts` 的 `readEnv()` 先读 `process.env`，读不到再兜底读
`getCloudflareContext().env`。新增环境变量一律走它。

### 3.5 PBKDF2 迭代次数不能超过 100000，默认 25000

workerd 的 Web Crypto 硬性拒绝 >100000 次：
`Pbkdf2 failed: iteration counts above 100000 are not supported`。
且免费版单次请求 CPU 上限 10ms，100k 次要约 25ms 会触发 1102。
默认 25000（约 6ms），可用 `PBKDF2_ITERATIONS` 在 1000~100000 间调整。
迭代次数存在哈希串 `pbkdf2$<iter>$salt$hash` 里，调参不会让老密码失效。

### 3.6 不要静态 import `better-sqlite3`

它是原生模块，进了 Worker 包就全站 500。
`next.config.mjs` 在生产构建里把 `@prisma/adapter-better-sqlite3$` 别名到
`lib/db/sqlite-adapter.stub.ts`（同签名空壳）。
**别名 key 必须用包名**，写成 `@/lib/...` 会被 tsconfig paths 先解析而失配。

### 3.7 `initOpenNextCloudflareForDev()` 只能在开发环境调

`next.config.mjs` 里有 `NODE_ENV === "development"` 判断，去掉会在 Windows 上栈溢出。

---

## 4. 技术栈

| 层 | 选型 |
|---|---|
| 框架 | Next.js 15 App Router、React 19、TypeScript |
| 样式 | Tailwind CSS + `tailwind-merge` + `clsx` |
| 数据 | Prisma 6.19（`driverAdapters` 预览特性）+ D1(线上) / better-sqlite3(本地) |
| 存储 | R2 → KV → 本地磁盘，三级降级（`lib/storage.ts` 的 `storageDriver()`） |
| AI | 裸 fetch 调 OpenAI 兼容接口（`lib/ai/client.ts`） |
| 网页解析 | `linkedom` + `@mozilla/readability`（**不要用 jsdom**，Workers 跑不了） |
| 校验 | zod（`lib/validation.ts`） |
| 测试 | Vitest + Testing Library，`tests/m*.test.ts` 按模块编号 |
| 部署 | `@opennextjs/cloudflare` + wrangler |

---

## 5. 目录地图

```
app/
  api/                 路由层，只做「解析请求 → 调 service → 包成 {ok,data}」
    auth/              注册/登录/me/登出
    travels/[id]/      行程 CRUD、sources、resources、plan、overview、itineraries
    sources/[id]/      extract（触发 AI）、extracted（确认入库）
    activities/[id]/   move（拖拽换位）
    tasks/[id]/        apply（应用方案）
    ai/health          AI 连通性自检（诊断用，需登录）
  (pages)              login / register / travels / trips
components/            UI 组件
lib/
  db.ts                按环境造 PrismaClient（D1 或 SQLite）+ 租户扩展
  db/tx.ts             runInTx：跨平台事务包装 ★
  env.ts               readEnv：跨平台环境变量读取 ★
  storage.ts           R2/KV/磁盘 三级存储
  ai/client.ts         裸 fetch 的 AI 客户端 ★
  services/            业务逻辑全在这（14 个模块），路由层不放逻辑
  validation.ts        zod schema
prisma/
  schema.prisma        13 张业务表
  migrations/          手写 SQL：0001_init.sql、0002_login_attempt.sql
tests/                 52 个文件，按 m1~m36 编号
docs/
  cloudflare-deploy.md 部署与排错手册
  AI-HANDOFF.md        本文件
scripts/               init.mjs、check-consistency.ts
wrangler.jsonc         Workers 配置（binding、compatibility_flags）
next.config.mjs        ★ 生产构建别名 + OpenNext dev 初始化
```

★ = 有平台专属陷阱，改动前先看第 3 节。

---

## 6. 一次改动的标准流程

```bash
cd travel-planner

# 1. 改代码（业务逻辑放 lib/services，路由只做转发）

# 2. 加测试（tests/mNN-xxx.test.ts，跟着现有编号往下排）

# 3. 三件套必须全过
npx tsc --noEmit          # 0 错误
npm test                  # 全绿
npx next build            # 构建通过

# 4. 提交（一个改动一个提交，message 写清「现象 + 原因 + 改法」）
git add <具体文件>        # 不要 git add -A，会带上无关文件
git commit -m "..."

# 5. 推送（本机需带代理，见第 9.6）
git -c http.proxy=http://127.0.0.1:7890 -c https.proxy=http://127.0.0.1:7890 push
```

Cloudflare 监听到 push 后自动构建，**2~4 分钟**生效，之后线上才是新代码。
问用户「好了吗」之前，先确认构建时间够了。

---

## 7. 数据库改动流程（最容易出错，务必照做）

改 `prisma/schema.prisma` 之后，**本地和线上要走两条不同的路**：

```bash
# 本地：直接同步
npx prisma db push

# 同时手写一份 SQL 给线上用
# 新建 prisma/migrations/0003_<描述>.sql，写等价的 CREATE/ALTER 语句
```

线上 D1 不会自动执行迁移，必须手动：

1. Cloudflare 控制台 → **Workers & Pages → D1 → `travel-planner` → Console**
2. 把 `0003_xxx.sql` 的**全文**粘进去执行
   （注意：粘 SQL 内容，不是文件名 —— 曾经粘文件名报 `near "prisma": syntax error`）
3. 执行后跑 `SELECT name FROM sqlite_master WHERE type='table'` 确认表数

另外：**D1 不支持 `PRAGMA foreign_keys=OFF` 之外的部分 DDL 组合**，
建表语句分开写比一次性大事务稳。参考 `0001_init.sql` 的写法（239 行 / 30 条独立语句）。

---

## 8. 环境变量

本地 `.env`，线上在 Worker → Settings → Variables and Secrets 配置：

| 变量 | 说明 | 线上是否 Secret |
|---|---|---|
| `AI_API_KEY` | 智谱 API Key，格式 `32位hex.16位`，共 **49** 字符 | ✅ |
| `AI_BASE_URL` | `https://open.bigmodel.cn/api/paas/v4` | ✅ |
| `AI_MODEL` | `glm-4-flash` | ✅ |
| `AI_VISION_MODEL` | `glm-4v-flash`（单次输出上限仅 **1024** tokens） | ✅ |
| `PBKDF2_ITERATIONS` | 可选，默认 25000，上限 100000 | 可选 |
| `DATABASE_URL` | 本地 `file:./data/app.db`，线上不需要 | — |

**注意**：`glm-4v-flash` 输出上限 1024，图片识别必须显式传 `maxTokens: 1024`
（`lib/services/extract.ts` 的 `VISION_MAX_TOKENS`），传 6000 会 400。
客户端另有兜底：400 报错里带「限制数值范围[1,N]」时自动按 N 重试一次。

---

## 9. 已经填平的平台级坑（别重犯）

### 9.1 Workers 免费版限制
- 包体积 3 MiB gzip（当前 887 KiB，余量够但要留意新依赖）
- 单次请求 CPU **10ms**（PBKDF2、大 JSON 解析都要算）
- 子请求 50 个、请求体 100 MB

### 9.2 D1 限制
- 不支持交互式事务（见 3.2）
- 单次查询返回行数有限，大表要分页
- 没有 `PRAGMA` 全套支持

### 9.3 OpenNext 在 Windows 本地构建会卡住
卡在 `.open-next/.build` 的 edge 配置产物路径，是它自己的 bug。
**结论：本地不要跑 `npm run deploy`，让 Cloudflare 的 Linux 环境构建。**
本地只用 `next build` 做校验。

### 9.4 `workers.dev` 域名在中国大陆被 DNS 污染
解析到 `199.59.149.234` / `2001::68f4:2b34`（假 IP），国内直连必然超时。
给国内用户用必须绑自定义域名（详见 `docs/cloudflare-deploy.md`）。
这不是代码问题。

### 9.5 Windows 上 `git` 不读系统代理
本机代理在 `127.0.0.1:7890`（FlClash），git 要用 `-c http.proxy=...` 显式指定，
否则报 `Recv failure: Connection was reset`。

### 9.6 沙箱/CI 清理目录
`rm -rf` 在某些沙箱里会因配额失败，改用 `mv` 到临时目录。

---

## 10. 常见任务怎么做（task recipes）

### 加一个 API 路由
1. `app/api/<路径>/route.ts`：用 `lib/api.ts` 的 `route(req, () => service(...))` 包一层
2. 业务逻辑写进 `lib/services/<模块>.ts`，**不要在路由里写逻辑**
3. 入参用 `lib/validation.ts` 的 zod schema 校验
4. 错误用 `lib/errors.ts` 的 `Errors.xxx()`（会映射成 `{ok:false, code, message}`）
5. 加测试：`tests/mNN-<名字>.test.ts`

### 加一个数据字段
1. 改 `prisma/schema.prisma` → `npx prisma db push`（本地）
2. 手写 `prisma/migrations/0003_xxx.sql`（线上用，见第 7 节）
3. 改 `lib/validation.ts` 的 schema
4. 改对应 service 的读写
5. 改 `lib/types.ts` 的 DTO
6. 前端组件同步
7. 测试 + 三件套

### 改 AI 提示词 / 换模型
- 提示词在 `lib/services/extract.ts`（提取）和 `lib/services/plan.ts`（规划）
- 换模型只改 Cloudflare 的 `AI_MODEL` / `AI_VISION_MODEL`，不用改代码
- 换服务商改 `AI_BASE_URL`，代码兼容 OpenAI 格式
- 验证连通性：登录后 `GET /api/ai/health`，返回 `probe.status: 200` 才算通

### 加一个前端页面
- 页面在 `app/`，组件在 `components/`
- 服务端组件直接调 `lib/services`；客户端组件走 `fetch('/api/...')`
- 样式只用 Tailwind，配色变量在 `app/globals.css`

---

## 11. 当前已知未完成 / 可继续做的方向

1. **自定义域名未绑**：国内访问受限（见 9.4），这是给外部用户用的前提
2. **测试账号残留**：D1 里有 `zz-probe` / `probe12345` 和「京都五日」行程，需清理
3. **视觉模型输出上限 1024**：攻略截图景点过多时 JSON 可能被截断，
   可考虑换 `glm-4v-plus` 或加「截断 JSON 抢救」逻辑
4. **没有 CI**：测试靠本地手动跑，可加 GitHub Actions
5. **D1 备份**：没有定时导出，可加 `wrangler d1 export` 的定时任务

---

## 12. 给接手 AI 的一句话

这个项目的复杂度不在业务，在**平台适配**。改任何东西之前，
先确认它会不会碰到第 3 节的七条约束；改完必须跑
`tsc` + `test` + `next build` 三件套。
线上出问题时，先看是不是「本地好、线上挂」——那就是平台适配问题，不是逻辑 bug。
