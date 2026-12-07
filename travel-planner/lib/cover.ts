/**
 * 封面图：本地图库 + 目的地匹配 + 用户自选。
 *
 * 纯展示层的规则，不改行程逻辑。优先级：用户自选（coverUrl）> 按目的地关键词匹配 > 通用图。
 */

/** 本地图库的分类：城市 / 乡村 / 自然，再加按目的地匹配用的几张 */
export type CoverGroup = "city" | "countryside" | "nature" | "destination";

export type LibraryCover = {
  id: string;
  /** 以 /covers/ 开头，Next 会直接从 public 目录返回 */
  src: string;
  label: string;
  group: CoverGroup;
};

export const COVER_GROUPS: Array<{ key: CoverGroup; label: string }> = [
  { key: "city", label: "城市" },
  { key: "countryside", label: "乡村" },
  { key: "nature", label: "自然" },
  { key: "destination", label: "目的地" },
];

/** 本地图片资源库：随项目一起分发，用户在旅行卡上可以直接挑 */
export const COVER_LIBRARY: LibraryCover[] = [
  { id: "city-street", src: "/covers/library/city-street.jpg", label: "老城街巷", group: "city" },
  { id: "city-dusk", src: "/covers/library/city-dusk.jpg", label: "城市暮色", group: "city" },
  {
    id: "countryside-village",
    src: "/covers/library/countryside-village.jpg",
    label: "梯田村落",
    group: "countryside",
  },
  {
    id: "countryside-field",
    src: "/covers/library/countryside-field.jpg",
    label: "麦田小路",
    group: "countryside",
  },
  { id: "nature-lake", src: "/covers/library/nature-lake.jpg", label: "雪山湖泊", group: "nature" },
  { id: "nature-coast", src: "/covers/library/nature-coast.jpg", label: "海崖浪花", group: "nature" },
  { id: "destination-kyoto", src: "/covers/kyoto.jpg", label: "京都", group: "destination" },
  { id: "destination-beijing", src: "/covers/beijing.jpg", label: "北京", group: "destination" },
];

const RULES: Array<{ match: RegExp; cover: string }> = [
  {
    match: /京都|奈良|大阪|神户|东京|富士|箱根|北海道|日本|japan|kyoto|osaka|tokyo/i,
    cover: "/covers/kyoto.jpg",
  },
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

/** 用户自选封面只认两种来源：项目自带的 /covers/…，或上传后由接口提供的 /api/covers/… */
const LIBRARY_URL = /^\/covers\/(?:library\/)?[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/;
const UPLOADED_URL = /^\/api\/covers\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;

export function isAllowedCoverUrl(url: unknown): url is string {
  return typeof url === "string" && (LIBRARY_URL.test(url) || UPLOADED_URL.test(url));
}

/**
 * 旅行卡片和内页侧栏实际该用哪张图：
 * 用户选过就用选的（哪怕目的地后来改了），没选过才按目的地自动匹配。
 */
export function resolveCover(travel: {
  coverUrl?: string | null;
  destination?: string | null;
}): string {
  return isAllowedCoverUrl(travel.coverUrl) ? travel.coverUrl : coverFor(travel.destination);
}

/**
 * 首页 Hero 用图：优先用当前视角里第一份旅行的目的地封面，
 * 没有旅行时退回通用 Hero 图。
 */
export function heroCoverFor(destinations: Array<string | null | undefined>): string {
  const first = destinations.find((d) => d && d.trim());
  return first ? coverFor(first) : HERO_COVER;
}
