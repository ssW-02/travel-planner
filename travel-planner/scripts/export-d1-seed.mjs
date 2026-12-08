import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

/**
 * 把本地 SQLite（Prisma 6 时代）的数据导出成可以喂给 D1 的 INSERT 语句。
 *
 * 两个必须处理的差异：
 * 1. 时间格式：Prisma 6 的 SQLite 存的是整数毫秒，Prisma 7 存 ISO 8601 字符串，
 *    直接搬过去日期会全错。
 * 2. 外键顺序：按依赖顺序输出，否则 D1 会拒绝插入。
 *
 * 用法：node scripts/export-d1-seed.mjs
 * 产物：data/d1-seed.sql
 * 应用：npx wrangler d1 execute travel-planner-db --remote --file=./data/d1-seed.sql
 */

const root = path.resolve(import.meta.dirname, "..");
const dbPath = path.join(root, "data", "app.db");
const outPath = path.join(root, "data", "d1-seed.sql");

if (!existsSync(dbPath)) {
  console.error("找不到 data/app.db，无需迁移");
  process.exit(1);
}

const schema = readFileSync(path.join(root, "prisma", "schema.prisma"), "utf8");
const dateColumns = {};
for (const m of schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)) {
  const cols = [];
  for (const line of m[2].split("\n")) {
    const f = line.trim().match(/^(\w+)\s+DateTime/);
    if (f) cols.push(f[1]);
  }
  dateColumns[m[1]] = cols;
}

// 依赖顺序：被引用的表先写
const ORDER = [
  "User",
  "TravelGroup",
  "Travel",
  "Source",
  "Resource",
  "ResourceSource",
  "Itinerary",
  "Activity",
  "Booking",
  "PlanVersion",
  "AiTask",
];

const db = new Database(dbPath, { readonly: true });

function sqlValue(value, isDate) {
  if (value === null || value === undefined) return "NULL";
  if (isDate && typeof value === "number") {
    return `'${new Date(value).toISOString()}'`;
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "bigint") return String(value);
  if (Buffer.isBuffer(value)) return `X'${value.toString("hex")}'`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

const lines = [
  "-- 由 scripts/export-d1-seed.mjs 生成，用于把本地数据导入 Cloudflare D1",
  "-- 时间字段已从整数毫秒转为 ISO 8601",
  "",
];

let total = 0;
for (const table of ORDER) {
  const exists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
    .get(table);
  if (!exists) continue;

  const rows = db.prepare(`SELECT * FROM "${table}"`).all();
  if (rows.length === 0) continue;

  const dates = new Set(dateColumns[table] ?? []);
  const cols = Object.keys(rows[0]);
  const colList = cols.map((c) => `"${c}"`).join(", ");

  lines.push(`-- ${table}: ${rows.length} 行`);
  for (const row of rows) {
    const values = cols.map((c) => sqlValue(row[c], dates.has(c))).join(", ");
    lines.push(`INSERT INTO "${table}" (${colList}) VALUES (${values});`);
  }
  lines.push("");
  total += rows.length;
}

db.close();
writeFileSync(outPath, lines.join("\n"), "utf8");
console.log(`已导出 ${total} 行 → ${path.relative(root, outPath)}`);
