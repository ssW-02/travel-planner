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

本项目**不需要导入数据**：本地库里只有 1 个账号、1 个分组、0 个行程，
上线后直接注册新账号即可（首个账号会自动认领 ownerId 为空的遗留数据，但这里没有遗留数据）。

如果将来要搬数据，注意两边都是 Prisma 6，时间字段格式一致，可以按 INSERT 直接搬；
但**账号密码哈希不可跨环境复用**（PBKDF2 参数写在哈希串里，理论上可搬，仍建议重新注册）。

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

### 2. 必须锁在 Prisma 6.19，不能升 7

这是本项目最重要的一条约束，吃过一次亏：

Prisma 7 的 rust-free client 用 `import("./query_compiler_bg.wasm?module")` 加载查询编译器。
`?module` 是 workerd 专有语法，**Next 的 webpack 不认识它**，会把它当成普通静态资源，
产出一个带 hash 的 `.wasm` 文件并让 import 返回路径字符串。运行时 Prisma 拿着这个字符串去读文件：

```
Invalid `prisma.loginAttempt.count()` invocation:
no such file or directory, readAll '/bundle/static/wasm/815cf95dd689a253.wasm'
```

结果是：页面能打开、能跳登录，但**所有真正查库的接口 500**。

Prisma 6.19 走的是另一条路——`@prisma/client` 在 workerd 条件下解析到 `wasm.js`，
引擎文件 `query_engine_bg.wasm` 由 **wrangler 在部署时编译成独立模块**
（dry-run 实测：2.1MB wasm，总体积 887 KiB gzip，远低于 3 MiB 上限）。
这条路不经过 webpack 的 wasm 处理，所以不会坏。

因此：

- `prisma` / `@prisma/client` / `@prisma/adapter-d1` / `@prisma/adapter-better-sqlite3` 全部固定 `6.19.0`，不要加 `^`
- `schema.prisma` 用经典 `prisma-client-js`，**不要**改回 `prisma-client` + `runtime = "cloudflare"`
- `next.config.mjs` 里**不要**再开 `experiments.asyncWebAssembly`（那是 Prisma 7 时期的补丁）

### 3. better-sqlite3 被 overrides 钉住版本

`@prisma/adapter-better-sqlite3@6.19.0` 声明依赖 `better-sqlite3@^11.9.0`，
而这台开发机没有 VC++ 构建工具，装 11.x 会走 node-gyp 编译并失败。
`package.json` 里用 `overrides` 统一到已经装好预编译产物的 `12.11.1`，接口兼容。
**这条不要删**，否则 `npm install` 会在 Windows 上编译失败。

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
| 页面 500，日志里 `Could not locate the Query Engine` | `@prisma/client` 进包时走成了 Node 版（`runtime/library`）。检查 `serverExternalPackages` 是否仍包含 `@prisma/client`、Prisma 版本是否被升级到 7 |
| 页面 500，日志里 `readAll '/bundle/static/wasm/...'` | Prisma 被装成了 7.x，见上面第 2 条 |
| 页面 500，日志里 `未拿到 D1 绑定` | `wrangler.jsonc` 的 `database_id` 还是占位符，或该 Worker 没绑上 D1 |
| Worker 启动即失败，日志提到 `better-sqlite3` | 生产构建没走 stub 别名；确认构建时 `NODE_ENV=production`（`next build` 会自动设置） |
| `WebAssembly` 相关报错（`compileStreaming` / `Wasm code generation`） | 同上：Prisma 7 的 WASM 加载路径，必须回到 6.19 |
| 上传报错、图片 404 | `FILES`（KV）binding 没绑上，或被识别成了磁盘存储（看 `storageDriver()` 返回值：应为 `kv`） |
| 登录后立刻掉线 | `wrangler secret` 没配全，或 D1 迁移没应用 |
| 注册/登录报 500，消息是 `Pbkdf2 failed: iteration counts above 100000 are not supported` | workerd 的 Web Crypto 对 PBKDF2 迭代次数有 100000 的硬上限。`lib/auth/password.ts` 默认已降到 25000，如需调整请改环境变量 `PBKDF2_ITERATIONS`（1000～100000） |
| 注册/登录 1102 `Worker exceeded CPU time limit` | 免费版每次请求 CPU 只有 10 ms，而 100k 次 PBKDF2-SHA256 约 25 ms。把 `PBKDF2_ITERATIONS` 降到 10000～25000，或升级到 Workers Paid（$5/月）后可提到 100000 |
| 日期全部错乱 | 数据是手工搬的，没走导出脚本 |
