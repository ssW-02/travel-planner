import type { Config } from "tailwindcss";

/**
 * 设计系统 · 令牌层
 *
 * 依据《TripLoom · 设计语言规范》，配色在 2026-12 改为「白底 + 海岸橘」：
 * 1. 底色一律纯白，分区靠发丝线而不是色差；奶油色不再出现；
 * 2. 主色取自首页封面：橘 #FF8357 只做徽章/进度这类色块，
 *    需要读的小字用它的深色版 #C1440E；
 * 3. 语义成功色取自封面的海水青 #0E7C7B；
 * 4. 标题是无衬线粗体，点缀词用衬线斜体；界面正文 13–15px；
 * 5. 圆角节奏固定：图片卡 24、玻璃面板 16、控件 10、按钮胶囊；
 * 6. 投影基本不用，只有玻璃层允许一层极淡的柔影；
 * 7. 间距沿用 8pt 栅格（4 / 8 / 12 / 16 / 24 / 32 / 40 / 48），
 *    写 p-5、py-9 之类的类名不会生成任何样式，由 tests/m19 兜底。
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        /* 白底：页面与侧栏同色，靠发丝线而不是色差来分区 */
        paper: "#FFFFFF", // 页面底色、侧栏底色
        paperDeep: "#F7F6F3", // 悬停、内嵌区、选中态
        paperHover: "#EDEBE6",
        surface: "#FFFFFF",
        surfaceAlt: "#FAFAF8",
        glass: "rgba(255,255,255,0.62)", // 玻璃白，配合 backdrop-blur-md(12px) 使用
        /* 墨色：标题、正文、主按钮 */
        ink: "#141414",
        inkSoft: "#333330",
        muted: "#6B6B66", // 约 60% 墨色
        faint: "#94948D",
        /* 发丝线：分隔线、输入框与卡片描边 */
        line: "rgba(20,20,20,0.10)",
        lineStrong: "rgba(20,20,20,0.22)",
        /* 海岸橘：来自首页封面的左栏色 */
        accent: "#C1440E", // 橘的深色版：链接、选中、眉标文字
        accentDeep: "#9A3206",
        accentSoft: "#FFEDE3", // 橘色浅底
        accentSoftDeep: "#FFD9C6",
        flame: "#FF8357", // 封面原色：圆形徽章、进度条
        /* 海水青：来自封面右侧的海水，只做「完成/有行程」这类语义色 */
        sea: "#0E7C7B",
        seaSoft: "#E3F2F1",
        /* 语义色：成功用海水青；提醒用中性灰；只有危险保留一个砖红 */
        ok: "#0B6B6A", // 海水青的深色版：小字与图标用它，浅底上也有 5:1
        okSoft: "#E3F2F1",
        warn: "#5A564E",
        warnSoft: "#F2F2EF",
        danger: "#A4453A",
        dangerSoft: "#F8E9E4",
      },
      spacing: {
        0: "0px",
        1: "4px",
        2: "8px",
        3: "12px",
        4: "16px",
        6: "24px",
        8: "32px",
        10: "40px",
        12: "48px",
      },
      borderRadius: {
        sm: "10px", // 控件：输入框、下拉框、行内提示条
        DEFAULT: "12px",
        md: "12px",
        lg: "16px", // 玻璃信息面板、表单面板
        xl: "20px",
        "2xl": "24px", // 图片卡、Hero、弹窗
      },
      boxShadow: {
        /* 玻璃层唯一允许的投影：极淡，只用于把玻璃从照片上托起来 */
        soft: "0 8px 24px rgba(20,20,20,0.06)",
        lift: "0 12px 32px rgba(20,20,20,0.10)",
        float: "0 24px 48px -16px rgba(20,20,20,0.18)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        /* 标题与正文同一套无衬线，靠字号和字重拉开层级 */
        display: ["var(--font-sans)"],
        /* 衬线体只给标题里的斜体点缀词用 */
        serif: ["var(--font-serif)"],
      },
      /**
       * 排版层级：48 / 32 / 24 / 18 / 14 / 13 / 12
       * 标题四档自带 700 字重，正文三档 400。
       */
      fontSize: {
        hero: ["48px", { lineHeight: "52px", letterSpacing: "-0.025em", fontWeight: "700" }],
        display: ["32px", { lineHeight: "36px", letterSpacing: "-0.02em", fontWeight: "700" }],
        title: ["24px", { lineHeight: "28px", letterSpacing: "-0.015em", fontWeight: "700" }],
        heading: ["18px", { lineHeight: "24px", letterSpacing: "-0.01em", fontWeight: "700" }],
        body: ["14px", { lineHeight: "20px" }],
        small: ["13px", { lineHeight: "16px" }],
        meta: ["12px", { lineHeight: "16px" }],
      },
      letterSpacing: {
        display: "-0.02em",
        eyebrow: "0.12em",
      },
      maxWidth: {
        content: "1120px",
        wide: "1280px",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.2s cubic-bezier(0, 0, 0.2, 1)",
      },
    },
  },
  plugins: [],
};
export default config;
