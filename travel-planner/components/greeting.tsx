/**
 * 首页问候语：固定文案，「Go」加粗，其余常规字重。
 * 侧栏与 Hero 大标题共用，保证两处写法一致。
 */
export const GREETING_LEAD = "Go";
export const GREETING_REST = "wherever you like";

export function Greeting({
  className,
  leadClassName,
  restClassName,
}: {
  className?: string;
  /** 追加到「Go」上的样式 */
  leadClassName?: string;
  /** 追加到「wherever you like」上的样式 */
  restClassName?: string;
}) {
  return (
    <span className={className}>
      <strong className={leadClassName}>{GREETING_LEAD}</strong>{" "}
      <span className={restClassName}>{GREETING_REST}</span>
    </span>
  );
}
