/**
 * 导轨分组符：一条居中发丝直线，长度取轨宽 60%；颜色随主题深浅色。
 */
export default function RailSeparator({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`h-px w-[60%] shrink-0 rounded-full bg-gray-300/80 dark:bg-white/15 ${className}`}
    />
  )
}