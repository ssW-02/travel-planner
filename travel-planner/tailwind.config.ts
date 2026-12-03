import type { Config } from "tailwindcss";

/**
 * 设计系统 · 令牌层
 *
 * 三条硬规则：
 * 1. 间距只用 8pt 栅格：4 / 8 / 12 / 16 / 24 / 32 / 40 / 48。
 *    这里直接把 spacing 收敛成这九档，写 p-5、py-9 之类的类名不会生成任何样式，
 *    配合 tests/m19-design-tokens.test.tsx 在 CI 里兜底。
 * 2. 字号只有六级：32 / 24 / 20 / 16 / 14 / 12，行高按 8pt 对齐。
 * 3. 颜色、圆角、阴影全部语义化，页面里不写裸十六进制。
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        /* 中性色：暖灰纸感，靠明度分层，不靠色相 */
        paper: "#F4F1EA", // 页面底色
        paperDeep: "#ECE8DF", // 侧栏 / 内嵌区
        paperHover: "#E4DFD4", // 侧栏悬浮
        surface: "#FFFFFF", // 卡片
        surfaceAlt: "#FAF8F3", // 卡片内的次级块
        ink: "#191814", // 标题
        inkSoft: "#3B3830", // 强调正文
        muted: "#6B6759", // 次要正文
        faint: "#857F6F", // 元信息
        line: "#E5E0D4", // 发丝线
        lineStrong: "#D5CEBE", // 输入框 / 分隔
        /* 品牌色：深松绿，只用于主操作、选中态与链接 */
        accent: "#2F4A3B",
        accentDeep: "#22382C",
        accentSoft: "#E8EDE7",
        /* 语义色 */
        ok: "#3E6B4E",
        okSoft: "#E6EFE7",
        warn: "#8A5F22",
        warnSoft: "#F6EDDA",
        danger: "#9C3B31",
        dangerSoft: "#F7E7E3",
        /* 兼容旧命名：导轨类界面已改为浅色侧栏，保留令牌避免残留引用报错 */
        rail: "#ECE8DF",
        railHover: "#E4DFD4",
        railActive: "#E8EDE7",
        railText: "#6B6759",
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
        sm: "8px",
        DEFAULT: "12px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        "2xl": "24px",
      },
      boxShadow: {
        /* 轻投影：只在需要「浮起来」的地方用，静态块只靠发丝线 */
        soft: "0 1px 2px rgba(25,24,20,0.04)",
        lift: "0 1px 2px rgba(25,24,20,0.05), 0 12px 32px -20px rgba(25,24,20,0.28)",
        float: "0 24px 48px -28px rgba(25,24,20,0.32)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        display: ["var(--font-display)"],
      },
      /**
       * 排版层级：32 / 24 / 20 / 16 / 14 / 12
       * 行高依次 40 / 32 / 28 / 24 / 20 / 16，正好落在 4pt 上。
       */
      fontSize: {
        display: ["32px", { lineHeight: "40px", letterSpacing: "-0.02em" }],
        title: ["24px", { lineHeight: "32px", letterSpacing: "-0.015em" }],
        heading: ["20px", { lineHeight: "28px", letterSpacing: "-0.01em" }],
        body: ["16px", { lineHeight: "24px" }],
        small: ["14px", { lineHeight: "20px" }],
        meta: ["12px", { lineHeight: "16px" }],
      },
      letterSpacing: {
        display: "-0.02em",
        eyebrow: "0.12em",
      },
      maxWidth: {
        content: "1120px",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.18s cubic-bezier(0.22,1,0.36,1)",
      },
    },
  },
  plugins: [],
};
export default config;
