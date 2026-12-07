import type { Config } from "tailwindcss";

/**
 * 设计系统 · 令牌层
 *
 * 依据《旅行计划助手 · 设计语言规范》：
 * 1. 色相只有奶油、墨色、鼠尾草绿、深绿、玻璃白、发丝线；
 * 2. 标题是无衬线粗体，点缀词用衬线斜体；界面正文 13–15px；
 * 3. 圆角节奏固定：图片卡 24、玻璃面板 16、控件 10、按钮胶囊；
 * 4. 投影基本不用，只有玻璃层允许一层极淡的柔影；
 * 5. 间距沿用 8pt 栅格（4 / 8 / 12 / 16 / 24 / 32 / 40 / 48），
 *    写 p-5、py-9 之类的类名不会生成任何样式，由 tests/m19 兜底。
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        /* 奶油纸感：页面与侧栏同色，靠发丝线而不是色差来分区 */
        paper: "#F6F2EA", // 页面底色、侧栏底色
        paperDeep: "#EFEAE0", // 悬停、内嵌区
        paperHover: "#E7E1D5",
        surface: "#FFFFFF",
        surfaceAlt: "#FBF9F4",
        glass: "rgba(255,255,255,0.55)", // 玻璃白，配合 backdrop-blur-md(12px) 使用
        /* 墨色：标题、正文、主按钮 */
        ink: "#141414",
        inkSoft: "#33332F",
        muted: "#6B6B66", // 约 60% 墨色
        faint: "#94948D",
        /* 发丝线：分隔线、输入框与卡片描边 */
        line: "rgba(20,20,20,0.12)",
        lineStrong: "rgba(20,20,20,0.24)",
        /* 鼠尾草绿与深绿：只做点缀，绿色面积控制在一屏 15% 以内 */
        accent: "#3E4A3A", // 深绿：浅绿之上的文字、选中态、链接
        accentDeep: "#2C3529",
        accentSoft: "#E4EBDB", // 鼠尾草绿浅底
        accentSoftDeep: "#D8E2CC",
        sage: "#A8B99A", // 圆形徽章、进度、选中指示
        /* 落地页主色：取自封面图的海岸橘 */
        flame: "#FF8357",
        /* 语义色：成功沿用深绿；提醒用中性墨色；只有危险保留一个砖红 */
        ok: "#3E4A3A",
        okSoft: "#E4EBDB",
        warn: "#5A564E",
        warnSoft: "#F1ECE2",
        danger: "#A4453A",
        dangerSoft: "#F6E8E3",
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
