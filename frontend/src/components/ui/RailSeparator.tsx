/**
 * 导轨分组符：一条浅色发丝直线，长度取轨宽 40%（居中刻意呼吸符，随轨宽缩放）。
 * SVG + crispEdges 把描边吸附到像素网格，避免分数坐标下两条线粗细/浓度不一致。
 */
export default function RailSeparator({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 1"
      preserveAspectRatio="none"
      aria-hidden
      className={`h-px w-[40%] shrink-0 text-gray-200 dark:text-white/15 ${className}`}
    >
      <path d="M0 0.5 H100" stroke="currentColor" strokeWidth="1" shapeRendering="crispEdges" />
    </svg>
  )
}