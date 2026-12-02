import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1c1c1a",
        muted: "#6b6b66",
        line: "#e6e4dd",
        paper: "#fbfaf7",
        accent: "#185fa5",
        accentSoft: "#e6f1fb",
        ok: "#0f6e56",
        okSoft: "#e1f5ee",
        warn: "#854f0b",
        warnSoft: "#faeeda",
        danger: "#a32d2d",
        dangerSoft: "#fcebeb",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
