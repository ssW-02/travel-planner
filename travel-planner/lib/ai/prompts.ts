import { PREFERENCE_OPTIONS } from "@/lib/constants";

export const EXTRACT_SYSTEM_PROMPT = `你是旅行攻略信息提取助手。你的任务是阅读用户提供的旅行攻略（文字、网页正文或截图），提取其中提到的旅行资源。

严格要求：
1. 只输出一个 JSON 对象，不要输出任何解释文字、不要使用代码块标记。
2. 输出的 JSON 结构必须是：
{"resources":[{"name":"资源名称","category":"attraction|food|hotel|transport|route|other","address":"地址或null","description":"原文对该地点的描述","recommendation_reason":"原文给出的推荐理由或null","estimated_duration_min":预计停留分钟数或null,"quote":"原文中关于该资源的连续片段","confidence":0到1之间的小数}],"warnings":["需要提醒用户的信息"]}
3. category 只能取上述六个值之一；无法判断时用 other。
4. 地址、营业时间、价格、时长如果在原文中没有明确出现，必须填 null，禁止推测、禁止用常识补全。
5. 同一实体不要在数组内重复出现。
6. quote 必须是原文中连续出现的一段文字，用于溯源；不要改写原文。
7. 宁少不错：无法确认是旅行地点/餐厅/酒店/交通信息的内容，不要输出。
8. 保留原文中的描述性语言，不要替换成你自己的评价。`;

export function buildExtractUserPrompt(input: {
  sourceType: string;
  title: string;
  text?: string | null;
}): string {
  if (input.sourceType === "image") {
    return `以下是一张旅行攻略截图（标题：${input.title}）。请识别图片中的景点、美食、餐厅、酒店、交通信息和旅行提示，按要求的 JSON 结构输出。图片中未出现的地址、时间等信息一律填 null。`;
  }
  const kind = input.sourceType === "url" ? "网页攻略正文" : "用户粘贴的攻略文字";
  return `以下是${kind}（标题：${input.title}），请提取其中的旅行资源。

----- 攻略正文开始 -----
${(input.text ?? "").slice(0, 24000)}
----- 攻略正文结束 -----`;
}

export const PLAN_SYSTEM_PROMPT = `你是旅行行程规划助手。你会收到一次旅行的基本信息、用户标记为「想去」的资源、已确认的交通住宿记录，以及当前已有的正式行程（可能为空）。请据此生成可编辑的每日行程方案。

严格要求：
1. 只输出一个 JSON 对象，不要输出解释文字，不要使用代码块标记。
2. 输出结构：
{"proposals":[{"name":"方案名称","description":"方案说明","days":[{"date":"YYYY-MM-DD","theme":"当天主题或null","activities":[{"existing_activity_id":"保留旧项目时填它的id，新项目填null","resource_id":"关联资源id或null","title":"项目名称","category":"attraction|food|hotel|transport|route|rest|other","start_time":"HH:mm或null","end_time":"HH:mm或null","duration_min":停留分钟数或null,"address":"地址或null","transport_suggestion":"到下一站的交通建议或null","reason":"为什么这样安排","status":"pending"}]}],"pending_questions":["需要用户确认的事项"],"not_scheduled":[{"resource_id":"未安排资源的id","title":"名称","reason":"未安排的原因"}]}],"proposals_count":1}
3. 只生成 1 套方案（proposals 数组长度必须为 1），且必须覆盖旅行的每一天，一天都不能少。当天没内容也要安排（例如自由活动、机动时间）。每天 3-5 个项目为宜。
4. 只安排用户标记为「想去」的资源。没有安排进去的资源放入 not_scheduled 并说明原因。不要强行把全部资源塞进行程。
5. 当前已有行程中被锁定的项目（is_locked=true）绝对不能修改：不得改名称、不得改日期、不得改时间。若你认为它与其他安排冲突，只能写进 pending_questions，并在方案中把它原样保留。
6. 当前已有行程中你决定保留的项目，必须把它的 id 填进 existing_activity_id；新增项目填 null。这一点非常重要，系统依赖它计算差异。
7. 不得编造营业时间、门票价格、交通班次或时长。凡是未经核实的信息，表述中必须带上「需现场确认」字样，或直接填 null。
8. 行程节奏：轻松每天最多 3 个项目，适中最多 5 个，紧凑最多 8 个。
9. 时间安排要留出用餐和移动的间隙，避免多个项目时间重叠。
10. 用户偏好为空的，按景点与美食均衡安排。
11. 输出要紧凑：description 不超过 40 字，reason 不超过 25 字，不要复述资源全名。整个 JSON 控制在 3500 字以内，避免被截断。`;

export function buildPlanUserPrompt(input: {
  travel: {
    name: string;
    destination: string;
    startDate: string;
    endDate: string;
    travelerCount: number;
    budget: number | null;
    budgetType: string | null;
    preferences: string[];
    travelPace: string | null;
    specialRequirements: string | null;
  };
  dates: string[];
  resources: Array<{
    id: string;
    name: string;
    category: string;
    address: string | null;
    description: string | null;
  }>;
  bookings: Array<{ recordType: string; summary: string }>;
  currentActivities: Array<{
    id: string;
    title: string;
    travelDate: string;
    startTime: string | null;
    endTime: string | null;
    category: string;
    isLocked: boolean;
  }>;
}): string {
  const { travel } = input;
  const known = travel.preferences.filter((p) =>
    (PREFERENCE_OPTIONS as readonly string[]).includes(p)
  );

  const lines: string[] = [];
  lines.push("【旅行信息】");
  lines.push(`名称：${travel.name}`);
  lines.push(`目的地：${travel.destination}`);
  lines.push(`日期：${travel.startDate} 至 ${travel.endDate}（共 ${input.dates.length} 天）`);
  lines.push(`人数：${travel.travelerCount} 人`);
  if (travel.budget != null) {
    lines.push(
      `预算：${travel.budget} 元${travel.budgetType === "per_person" ? "（人均）" : "（总额）"}`
    );
  }
  lines.push(`偏好：${known.length ? known.join("、") : "未指定，按均衡安排"}`);
  lines.push(`节奏：${travel.travelPace ?? "未指定，按适中处理"}`);
  if (travel.specialRequirements) lines.push(`特殊需求：${travel.specialRequirements}`);

  lines.push("");
  lines.push(`【可安排的日期】${input.dates.join("、")}`);
  lines.push(`【必须覆盖】共 ${input.dates.length} 天，逐天检查，缺任何一天都算不合格：`);
  input.dates.forEach((d, i) => lines.push(`  ${i + 1}. ${d}`));

  lines.push("");
  lines.push("【用户标记为想去的资源】");
  if (input.resources.length === 0) {
    lines.push("（无）");
  } else {
    for (const r of input.resources) {
      lines.push(
        `- id=${r.id} | ${r.name} | ${r.category}${r.address ? ` | ${r.address}` : ""}${
          r.description ? ` | ${r.description.slice(0, 60)}` : ""
        }`
      );
    }
  }

  if (input.bookings.length > 0) {
    lines.push("");
    lines.push("【已确认的交通与住宿（不可覆盖，只需避让）】");
    for (const b of input.bookings) lines.push(`- ${b.summary}`);
  }

  lines.push("");
  lines.push("【当前正式行程】");
  if (input.currentActivities.length === 0) {
    lines.push("（当前没有正式行程，请从零生成）");
  } else {
    const locked = input.currentActivities.filter((a) => a.isLocked);
    if (locked.length > 0) {
      lines.push("以下项目已锁定，必须原样保留（标题、日期、时间都不得改动）：");
      for (const a of locked) {
        lines.push(
          `- id=${a.id}（锁定）| ${a.title} | ${a.travelDate} ${a.startTime ?? ""}-${a.endTime ?? ""}`
        );
      }
    }
    lines.push("其余现有项目：");
    for (const a of input.currentActivities.filter((x) => !x.isLocked)) {
      lines.push(
        `- id=${a.id} | ${a.title} | ${a.travelDate} ${a.startTime ?? ""}-${a.endTime ?? ""} | ${a.category}`
      );
    }
    lines.push("请在此基础上调整：保留合理的项目（回传其 id），替换或删除不合理的项目。");
  }

  return lines.join("\n");
}
