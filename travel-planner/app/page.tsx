import Link from "next/link";
import { LoomMark } from "@/components/loom-mark";
import { LandingSearch } from "@/components/landing-search";
import { Button } from "@/components/ui";

/**
 * 落地页：按参考海报的比例布局 ——
 * 左右 39:61 分栏，橙色左栏自上而下是 产品 logo、三行大标题、副标题和两个胶囊按钮，
 * 标题字号 ≈10.3vw，最长的 wherever 溢出面板压到右侧照片上（w-max + z-10）。
 * 搜索条浮在照片上，垂直居中，右缘与页面左边距对称（88px）。
 */
export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col bg-flame lg:flex-row">
      {/* 左栏海报：z-10 让溢出的标题盖在照片上；logo 固定在左上角，其余内容垂直居中 */}
      <section className="relative z-10 flex w-full shrink-0 flex-col px-8 py-10 lg:w-[39%] lg:px-[88px]">
        <Link
          href="/trips"
          aria-label="TripLoom"
          className="inline-flex items-center gap-3 text-ink transition-opacity hover:opacity-80"
        >
          {/* 橙底上的反色 logo：墨色圆底 + 海岸橘织机标记，与内页白色徽章同形 */}
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-flame">
            <LoomMark size={18} />
          </span>
          <span className="text-heading font-bold tracking-display">TripLoom</span>
        </Link>

        <div className="flex flex-1 flex-col justify-center py-10">
          <h1 className="poster w-max text-hero text-ink">
            Go{" "}
            <br />
            wherever{" "}
            <br />
            you like
          </h1>
          <p className="mt-10 text-title font-normal leading-6 text-ink/85">
            Plan your journey, your way.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-3">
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
        </div>
      </section>

      <section className="relative min-h-[520px] flex-1 bg-ink/5">
        {/* object-right：沙滩在照片右侧，窄窗口时裁左边开阔水面，保住沙滩和礁石 */}
        <img
          src="/covers/landing.jpg"
          alt="热带海岸的航拍景色"
          className="absolute inset-0 h-full w-full object-cover object-right"
        />
        {/* 参考图里搜索条右缘与左栏文字左边距对称，宽度约 38.7vw */}
        <div className="absolute left-8 right-8 top-1/2 -translate-y-1/2 lg:left-auto lg:right-[88px]">
          <LandingSearch />
        </div>
      </section>
    </main>
  );
}
