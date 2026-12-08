# 部署到 Cloudflare Workers

> 这份文档对应已经改完的代码。照顺序做一遍即可上线，不需要再改代码。

## 为什么不是 Pages

Cloudflare Pages 上的 Next.js 走的是 `@cloudflare/next-on-pages`，它已经停止跟进新版本，只支持 Edge runtime。
本项目的服务端代码要查库、要用 Node 兼容层，**只能走 Workers + `@opennextjs/cloudflare`**。

所以在 Cloudflare 控制台里要建的是 **Worker**，不是 Pages 项目。Git 仓库照样复用，只是入口不同。

---

## 一次性准备

以下命令在项目根目录执行，需要先 `npx wrangler login`。

### 1. 建 D1 数据库

```bash
npx wrangler d1 create travel-planner-db
```

输出里会有一段 `d1_databases` 配置，把其中的 `database_id` 复制到 `wrangler.jsonc`，
替换 `REPLACE_WITH_D1_DATABASE_ID`。

### 2. 建文件存储：KV（默认，不需要绑卡）

图片存在 KV 里。KV 是免费计划自带的，**不需要绑定支付方式**，单值上限 25MB，
免费额度 1GB 存储 / 每天 10 万次读。

```bash
npx wrangler kv namespace create FILES
```

控制台也行：**Storage & Databases → KV → Create a namespace**，名字随意（binding 名才是关键）。
建好后把返回的 namespace id 填进 `wrangler.jsonc` 的 `REPLACE_WITH_KV_NAMESPACE_ID`。

`lib/storage.ts` 会自动按可用 binding 选驱动，优先级 **R2 → KV → 磁盘**：

| 环境 | 驱动 |
|---|---|
| 有 `UPLOADS`（R2） | r2 |
| 只有 `FILES`（KV） | kv |
| 两者都没有（本地开发 / 测试） | disk |

以后开通了 R2（需要绑卡），把 `wrangler.jsonc` 里的 `r2_buckets` 取消注释、删掉 `kv_namespaces`，
代码一行都不用改，已上传的旧文件需要自己再搬一次。

### 3. 建表

```bash
# 本地（.wrangler/state 下的模拟库，给本地调试用）
npx wrangler d1 migrations apply travel-planner-db --local

# 线上
npx wrangler d1 migrations apply travel-planner-db --remote
```

迁移文件在 `prisma/migrations/`：

- `0001_init.sql` —— 全部业务表
- `0002_login_attempt.sql` —— 登录失败计数表

以后改 schema 的流程：改 `schema.prisma` → `npx prisma migrate diff --from-schema <旧副本> --to-schema prisma/schema.prisma --script > prisma/migrations/0003_xxx.sql` → 再 apply。

### 4. 导入现有数据（**本项目可以直接跳过**）

先看本地库里到底有什么：

```bash
node -e "const D=require('better-sqlite3');const db=new D('data/app.db',{readonly:true});const t=db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%'\").all().map(r=>r.name);for(const n of t){const c=db.prepare('SELECT COUNT(*) c FROM \"'+n+'\"').get().c;if(c)console.log(n,c)}"
```

当前结果只有 `User:1 / Session:1 / TravelGroup:1`，**没有行程、没有资源、没有计划**，没有值得搬的数据。
所以这一整步跳过，上线后重新注册一个账号即可（首个注册的账号会自动认领无主数据，但这里没有无主数据）。

真要迁移时才执行：

```bash
node scripts/export-d1-seed.mjs
npx wrangler d1 execute travel-planner-db --remote --file=./data/d1-seed.sql
```

脚本会把本地 `data/app.db` 里的数据导出成 INSERT，**并自动把时间字段从整数毫秒转成 ISO 字符串**
（Prisma 7 换了存储格式，直接搬会日期全错）。

导入后可以用原来的账号密码直接登录。如果不想迁移数据，跳过这步，上线后重新注册即可。

### 5. 配置密钥

```bash
npx wrangler secret put AI_API_KEY
npx wrangler secret put AI_BASE_URL
npx wrangler secret put AI_MODEL
npx wrangler secret put AI_VISION_MODEL
```

注意：本地的 `.env` **在线上完全不生效**，密钥只认 `wrangler secret`。

---

## 部署

### 方式 A：命令行

```bash
npm run deploy
```

等价于 `opennextjs-cloudflare build` + `opennextjs-cloudflare deploy`。

### 方式 B：GitHub 自动部署（推荐）

**先建 D1 和 KV**（上面第 1、2 步），把 `database_id` 填进 `wrangler.jsonc` 并推送到仓库——
否则 `wrangler deploy` 会因为占位符不是合法 uuid 直接失败。

然后再连仓库：控制台 **Workers & Pages → Create application**，
这里有个关键分叉：**不要点页面底部的「Continue to Pages」**，那是 Pages 工作流，跑不了本项目。
在 Workers 区块里选 **Import a repository → Get started**，然后选仓库并填写：

| 项 | 值 |
|---|---|
| Project name | `travel-planner`（**必须和 `wrangler.jsonc` 的 `name` 一致**，否则会多建一个 Worker） |
| Build command | `npx opennextjs-cloudflare build`（内部会先跑 `npm run build`，即 `prisma generate && next build`） |
| Deploy command | `npx wrangler deploy` |
| Root directory | `travel-planner`（**注意**：仓库根在工作区上一层，Next 项目在 `travel-planner/` 子目录里；留空会找不到 `package.json`） |
| Build variables | 不需要；Node 版本由仓库里的 `.node-version` 固定为 22 |

绑定的 D1 / KV 会随 `wrangler.jsonc` 一起生效，不需要在控制台手填 binding。

运行时密钥在 Worker 的 **Settings → Variables and Secrets** 里加（类型选 Secret），不要加在 Build variables：
构建期用不到，运行时才需要。

---

## 本地开发

```bash
npm run dev     # 走本地 SQLite + 磁盘，行为和测试一致，最快
npm run preview # 走 workerd，验证真实的 Workers 运行时（D1 / KV binding 生效）
```

`npm run preview` 才是和生产同构的环境，**上线前至少用它跑一遍登录和建行程**。

想用 `next dev` 直接连本地 D1/KV：

```bash
USE_CLOUDFLARE_BINDINGS=1 npm run dev
```

---

## 已知限制（务必知道）

### 1. D1 没有事务

D1 官方不支持事务。Prisma 的 `$transaction` 在 D1 上会**静默降级**成逐条执行，失败不回滚。
本项目有 11 处 `$transaction`，代码里保留了原样，含义是：

- 本地 SQLite：真事务（测试覆盖的是这个）
- 线上 D1：顺序执行，没有原子性

已经做的加固：`lib/services/plan.ts` 的 `applyTx` 会在应用方案中途失败时，把任务标成 `failed`
并写明「可能只写入了一部分」，避免用户看到仍是「可应用」而重复点击、把活动建两遍。

其余多表写入（恢复版本、合并资源、确认识别结果）都设计成幂等或可重试：
重复执行不会产生重复数据，最坏情况是「写了一半，再点一次补齐」。

### 2. 时间格式变了

Prisma 6 在 SQLite 里存整数毫秒，Prisma 7 存 ISO 8601 字符串。
新写入的数据没问题；**老数据必须经过 `scripts/export-d1-seed.mjs` 转换**，不要手工搬。

### 3. Prisma 7 的 WASM 有已知坑

Prisma 7 的查询编译器是 WASM。Cloudflare 对动态 WASM 编译有限制，
Prisma 官方 issue 里有过 `WebAssembly.compileStreaming is not a function` 的报告。

本项目已做的规避：

- `next.config.mjs` 开了 `experiments.asyncWebAssembly`，让 webpack 正确识别 WASM
- schema 用 `runtime = "cloudflare"`，生成面向 workerd 的客户端

**上线前必须在 `npm run preview` 里实测一次查库**，确认没有 WASM 相关报错。
如果遇到，回退方案是按 Prisma 官方 issue 的建议降级到 6.19，或改用 Drizzle。

### 4. 网页正文解析不再用 jsdom

`lib/fetch-url.ts` 已从 jsdom 换成 linkedom（纯 JS，能在 Workers 跑）。
jsdom 只保留为测试依赖，业务代码不再引用。

### 5. 本地 SQLite 驱动不会进 Worker 包

`lib/db.ts` 同时支持 D1（线上）和 better-sqlite3（本地/测试）。后者是原生 `.node` 模块，
而且 `@prisma/adapter-better-sqlite3` 在**模块顶层**就 `require("better-sqlite3")`——
只要它进了包，Worker 在加载阶段就会失败，所有路由 500。

处理方式：生产构建时 `next.config.mjs` 把 `@prisma/adapter-better-sqlite3` 别名到
`lib/db/sqlite-adapter.stub.ts`（同签名的空壳），本地开发与测试不受影响。
验证方法：`npx next build` 后执行
`grep -rl "better-sqlite3" .next/server --include=*.js | wc -l`，应为 `0`。

---

## 排错

| 现象 | 原因 |
|---|---|
| 页面 500，日志里 `Could not locate the Query Engine` | 用到了旧版 client，检查 `lib/prisma-client` 是否指向 `lib/generated/prisma` |
| 页面 500，日志里 `未拿到 D1 绑定` | `wrangler.jsonc` 的 `database_id` 还是占位符，或该 Worker 没绑上 D1 |
| Worker 启动即失败，日志提到 `better-sqlite3` | 生产构建没走 stub 别名；确认构建时 `NODE_ENV=production`（`next build` 会自动设置） |
| `WebAssembly.compileStreaming is not a function` | Prisma 7 的 WASM 加载问题，见上面第 3 条 |
| 上传报错、图片 404 | `FILES`（KV）binding 没绑上，或被识别成了磁盘存储（看 `storageDriver()` 返回值：应为 `kv`） |
| 登录后立刻掉线 | `wrangler secret` 没配全，或 D1 迁移没应用 |
| 日期全部错乱 | 数据是手工搬的，没走导出脚本 |
