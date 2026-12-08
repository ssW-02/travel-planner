import Link from "next/link";
import { Compass } from "lucide-react";
import { LandingSearch } from "@/components/landing-search";
import { Button } from "@/components/ui";

/**
 * 落地页：左栏是橙色海报（大标题 + 两个入口），右侧是目的地航拍。
 * 搜索条浮在照片上，按地点 / 日期 / 人数直接找到已有旅行计划。
 */
export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col bg-flame lg:flex-row">
      {/* 三七分：左栏海报约 30%，右侧照片吃掉剩余的 70% */}
      <section className="flex w-full shrink-0 flex-col justify-between gap-12 px-8 py-8 lg:w-[30%] lg:px-10 lg:py-12">
        <Link
          href="/trips"
          className="inline-flex items-center gap-2 text-small font-semibold text-ink/70 transition-colors hover:text-ink"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-ink/30">
            <Compass size={14} />
          </span>
          旅行计划助手
        </Link>

        <div>
          <h1 className="poster text-hero text-ink">
            Go{" "}
            <br />
            wherever{" "}
            <br />
            you like
          </h1>
          <p className="mt-6 text-body text-ink/80">Plan your journey, your way.</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/travels/new">
              <Button variant="primary" size="lg" className="px-8">
                New Trip
              </Button>
            </Link>
            <Link href="/trips">
              <Button variant="outline" size="lg" className="border-ink/50 px-8">
                Trips
              </Button>
            </Link>
          </div>
        </div>

        <p className="max-w-[320px] text-meta leading-4 text-ink/60">
          把零散的攻略整理成一份可以持续修改、维护和更新的旅行计划。
        </p>
      </section>

      <section className="relative min-h-[520px] flex-1 bg-ink/5">
        <img
          src="/covers/landing.jpg"
          alt="热带海岸的航拍景色"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute left-8 right-8 top-1/2 -translate-y-1/2 lg:left-12 lg:right-12">
          <LandingSearch />
        </div>
      </section>
    </main>
  );
}
