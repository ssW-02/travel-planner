import type { Metadata } from "next";
import { Playfair_Display, Prata } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

/* 内页点缀词的衬线体：带真正的斜体，中文回退到宋体系 */
const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-playfair",
  display: "swap",
});

/* 落地页海报标题：参考图用的是 Prata 这种中等对比、字幅偏宽的衬线体，
   与 Playfair 的极细发丝线不同，所以单独注入 --font-poster */
const prata = Prata({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-poster",
  display: "swap",
});

export const metadata: Metadata = {
  title: "TripLoom",
  description: "把零散的旅行攻略，整理成一份可以持续修改的旅行计划",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className={`${playfair.variable} ${prata.variable}`}>
      <body>
        {/* 窄窗口提示：三栏布局在 1024 以下会挤，明确告诉用户原因而不是让它错位 */}
        <div className="narrow-hint">
          当前窗口偏窄，部分内容会挤在一起。建议把浏览器窗口放大到 1280 以上使用。
        </div>
        {children}
        <Toaster position="top-center" toastOptions={{ duration: 2600 }} />
      </body>
    </html>
  );
}
