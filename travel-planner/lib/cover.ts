/**
 * 目的地 → 封面图。
 *
 * 纯展示层的映射，不改数据结构：按目的地文字里的关键词挑一张最贴近的图，
 * 认不出来就用通用风景图兜底。想新增目的地时，往 RULES 里加一条即可。
 */
const RULES: Array<{ match: RegExp; cover: string }> = [
  { match: /京都|奈良|大阪|神户|东京|富士|箱根|北海道|日本|japan|kyoto|osaka|tokyo/i, cover: "/covers/kyoto.jpg" },
  { match: /北京|故宫|长城|beijing|peking/i, cover: "/covers/beijing.jpg" },
];

/** 任何目的地都能用的通用风景图，也是图加载失败时的兜底 */
export const DEFAULT_COVER = "/covers/generic.jpg";

/** 首页 Hero 大图：看全部旅行时使用 */
export const HERO_COVER = "/covers/hero.jpg";

export function coverFor(destination?: string | null): string {
  const text = (destination ?? "").trim();
  if (!text) return DEFAULT_COVER;
  for (const r of RULES) {
    if (r.match.test(text)) return r.cover;
  }
  return DEFAULT_COVER;
}

/**
 * 首页 Hero 用图：优先用当前视角里第一份旅行的目的地封面，
 * 没有旅行时退回通用 Hero 图。
 */
export function heroCoverFor(destinations: Array<string | null | undefined>): string {
  const first = destinations.find((d) => d && d.trim());
  return first ? coverFor(first) : HERO_COVER;
}
