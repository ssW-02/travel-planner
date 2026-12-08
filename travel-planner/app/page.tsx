import Link from "next/link";
import { LandingSearch } from "@/components/landing-search";
import { Button } from "@/components/ui";

/**
 * 落地页：完全复刻参考海报的比例 ——
 * 左右 39:61 分栏，橙色左栏只有三行大标题、副标题和两个胶囊按钮，
 * 标题字号 ≈11.7vw，最长的 wherever 溢出面板压到右侧照片上（w-max + z-10）。
 * 搜索条浮在照片上，垂直居中，右缘与页面左边距对称（88px）。
 */
export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col bg-flame lg:flex-row">
      {/* 左栏海报：z-10 让溢出的标题盖在照片上；内容整体垂直居中 */}
      <section className="relative z-10 flex w-full shrink-0 flex-col justify-center px-8 py-10 lg:w-[39%] lg:px-[88px]">
        <h1 className="poster w-max text-hero text-ink">
          Go{" "}
          <br />
          wherever{" "}
          <br />
          you like
        </h1>
        <p className="mt-12 text-title font-normal leading-6 text-ink/85">
          Plan your journey, your way.
        </p>
        <div className="mt-[64px] flex flex-wrap items-center gap-3">
          <Link href="/travels/new">
            <Button variant="primary" size="poster">
              New Trip
            </Button>
          </Link>
          <Link href="/trips">
            <Button variant="outline" size="poster" className="border-ink/60">
              Trips
            </Button>
          </Link>
        </div>
      </section>

      <section className="relative min-h-[520px] flex-1 bg-ink/5">
        <img
          src="/covers/landing.jpg"
          alt="热带海岸的航拍景色"
          className="absolute inset-0 h-full w-full object-cover"
        />
        {/* 参考图里搜索条右缘与左栏文字左边距对称，宽度约 38.7vw */}
        <div className="absolute left-8 right-8 top-1/2 -translate-y-1/2 lg:left-auto lg:right-[88px]">
          <LandingSearch />
        </div>
      </section>
    </main>
  );
}
