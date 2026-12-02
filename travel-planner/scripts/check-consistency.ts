// 数据一致性巡检命令行工具
// 用法：npm run check
// 退出码：0 = 没有 error 级问题（可能有 warning）；1 = 存在 error 级问题
//
// 只读，不修改任何数据。

import { checkConsistency, ISSUE_LABELS } from "../lib/services/consistency";
import { prisma } from "../lib/db";

function line(s = "") {
  process.stdout.write(s + "\n");
}

async function main() {
  const report = await checkConsistency();

  line("");
  line("数据一致性巡检");
  line("=".repeat(46));
  line(`检查时间：${new Date(report.checkedAt).toLocaleString("zh-CN")}`);
  line(`数据库：${process.env.DATABASE_URL ?? "(未设置)"}`);
  line("");

  if (report.issues.length === 0) {
    line("未发现任何问题。");
    line("");
    return 0;
  }

  const errors = report.issues.filter((i) => i.severity === "error");
  const warnings = report.issues.filter((i) => i.severity === "warning");

  line("汇总");
  line("-".repeat(46));
  for (const [code, count] of Object.entries(report.counts)) {
    const label = ISSUE_LABELS[code] ?? code;
    line(`  ${label}：${count} 条`);
  }
  line("");

  for (const [title, list] of [
    ["必须处理", errors],
    ["建议关注", warnings],
  ] as const) {
    if (list.length === 0) continue;
    line(`${title}（${list.length}）`);
    line("-".repeat(46));
    for (const issue of list) {
      line(`  · ${issue.message}`);
      line(`    记录 id：${issue.entityId}`);
      line(`    处理建议：${issue.hint}`);
      line("");
    }
  }

  line(
    report.ok
      ? "结论：没有阻断性问题，可以继续使用。"
      : "结论：存在必须处理的问题，建议先按上面的建议清理。"
  );
  line("");
  return report.ok ? 0 : 1;
}

main()
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  })
  .catch(async (e) => {
    line(`巡检执行失败：${e instanceof Error ? e.message : String(e)}`);
    await prisma.$disconnect();
    process.exit(2);
  });
