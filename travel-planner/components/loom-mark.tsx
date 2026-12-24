/**
 * TripLoom 品牌标记：一台织机 + 正在穿过的梭子。
 *
 * 意象来自 loom（织布机）：两根立柱与顶梁是机架，几根竖线是经线，
 * 那道横穿的实心梭子是纬线 —— 零散的攻略像一根根线，织成一段完整的行程。
 * 用 currentColor 取色，配在墨色圆底或海岸橘圆底上都能用。
 */
export function LoomMark({
  size = 18,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      data-loom-mark
      className={className}
    >
      {/* 顶梁 */}
      <path d="M4.5 4.5h15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {/* 两根立柱 */}
      <path d="M6 4.5v15M18 4.5v15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {/* 经线 */}
      <path d="M10 7.5V19M14 7.5V19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      {/* 梭子（纬线）横穿 */}
      <rect x="2.5" y="10.8" width="19" height="3.4" rx="1.7" fill="currentColor" />
    </svg>
  );
}
