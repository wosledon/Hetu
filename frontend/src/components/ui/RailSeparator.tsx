import { useId } from 'react'

/**
 * 导轨分组符：河图点阵意象的 SVG 分隔饰线——两端渐隐发丝线 + 双点 + 中心菱形。
 * 颜色走 currentColor（调用处给 tone），深浅色由文字色切换；宽度收在 64px 内以适配折叠轨。
 */
export default function RailSeparator({ className = '' }: { className?: string }) {
  const id = useId()
  const left = `${id}-l`
  const right = `${id}-r`
  return (
    <svg
      viewBox="0 0 72 8"
      aria-hidden
      className={`h-2 w-16 max-w-full shrink-0 text-gray-400/70 dark:text-white/30 ${className}`}
    >
      <defs>
        <linearGradient id={left} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={right} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <path d="M4 4h22" stroke={`url(#${left})`} strokeWidth="1" />
      <path d="M46 4h22" stroke={`url(#${right})`} strokeWidth="1" />
      <circle cx="30" cy="4" r="1.3" fill="currentColor" />
      <circle cx="42" cy="4" r="1.3" fill="currentColor" />
      <path d="M36 1.2 38.8 4 36 6.8 33.2 4Z" fill="currentColor" />
    </svg>
  )
}