import type { Config } from "tailwindcss";

/**
 * 设计令牌：颜色、圆角、阴影、字号都在这里定义，
 * 页面里只用语义类名（accent / line / soft…），不写裸十六进制，
 * 换肤时才不用满仓搜索替换。
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#161a17",
        inkSoft: "#3f4640",
        muted: "#6c736c",
        faint: "#9aa199",
        line: "#e5e7e2",
        lineStrong: "#d5d9d3",
        paper: "#f7f7f4",
        surface: "#ffffff",
        accent: "#14664b",
        accentDeep: "#0e4d38",
        accentSoft: "#e8f3ec",
        ok: "#1d7a5f",
        okSoft: "#e3f4ec",
        warn: "#8a5a12",
        warnSoft: "#fbf0dc",
        danger: "#a8382f",
        dangerSoft: "#fbeceb",
        rail: "#131a16",
        railHover: "#1d2721",
        railActive: "#22302a",
        railText: "#b8c4bc",
      },
      borderRadius: {
        xl: "14px",
        "2xl": "18px",
        "3xl": "24px",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(22,26,23,0.04), 0 1px 3px rgba(22,26,23,0.03)",
        lift: "0 8px 24px -12px rgba(22,26,23,0.18), 0 2px 6px rgba(22,26,23,0.04)",
        rail: "0 1px 0 rgba(255,255,255,0.04) inset",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      /**
       * 字号阶梯：整体上抬过两轮，13px 是可读下限（仅用于辅助信息），
       * 正文 16px、列表主名称 17px、区块标题 22px、页面标题 30px。
       * 页面里不要再写 text-[Npx]，用这里的语义类名。
       */
      fontSize: {
        meta: ["13px", { lineHeight: "1.5" }],
        label: ["14px", { lineHeight: "1.5" }],
        body: ["16px", { lineHeight: "1.7" }],
        lead: ["17px", { lineHeight: "1.6" }],
        title: ["22px", { lineHeight: "1.35" }],
        hero: ["30px", { lineHeight: "1.2" }],
      },
      letterSpacing: {
        display: "-0.015em",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.22s cubic-bezier(0.22,1,0.36,1)",
      },
    },
  },
  plugins: [],
};
export default config;
